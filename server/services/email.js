const nodemailer = require('nodemailer');
const EmailVerification = require('../models/EmailVerification');

const isSmtpConfigured = () => {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM } = process.env;
  return Boolean(SMTP_HOST && SMTP_PORT && SMTP_USER && SMTP_PASS && EMAIL_FROM);
};

const createTransport = () => {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!isSmtpConfigured()) {
    throw new Error('Email delivery is not configured. Set BREVO_API_KEY and EMAIL_FROM, or configure the SMTP variables.');
  }

  const port = Number(SMTP_PORT);
  const secure = process.env.SMTP_SECURE !== undefined
    ? process.env.SMTP_SECURE === 'true'
    : port === 465;

  return nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
  });
};

const parseSender = (value) => {
  const sender = String(value || '').trim();
  const match = sender.match(/^\s*(.*?)\s*<([^<>]+)>\s*$/);
  if (!match) return { email: sender };
  const name = match[1].trim().replace(/^["']|["']$/g, '');
  return name ? { name, email: match[2].trim() } : { email: match[2].trim() };
};

// Render's SMTP connection to Brevo times out before a connection is established.
// Use Brevo's HTTPS API in production when an API key is configured; keep SMTP as
// a compatibility fallback for local environments and hosts that permit SMTP.
const sendWithBrevoApi = async (message) => {
  if (!process.env.BREVO_API_KEY) {
    throw new Error('BREVO_API_KEY is not configured. Create a Brevo API key and add it to the Render service environment.');
  }
  if (!process.env.EMAIL_FROM) {
    throw new Error('EMAIL_FROM is not configured.');
  }
  if (typeof fetch !== 'function' || typeof AbortController !== 'function') {
    throw new Error('This Node.js runtime does not support the fetch API required for Brevo HTTPS email delivery.');
  }

  const payload = {
    sender: parseSender(process.env.EMAIL_FROM),
    to: [{ email: message.to }],
    subject: message.subject,
  };
  if (message.text) payload.textContent = message.text;
  if (message.html) payload.htmlContent = message.html;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  if (typeof timeout.unref === 'function') timeout.unref();

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': process.env.BREVO_API_KEY,
        'content-type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const responseText = await response.text();
    let responseBody = {};
    if (responseText) {
      try { responseBody = JSON.parse(responseText); } catch { responseBody = {}; }
    }

    if (!response.ok) {
      const detail = typeof responseBody.message === 'string'
        ? responseBody.message
        : `HTTP ${response.status}`;
      const error = new Error(`Brevo rejected the transactional email: ${detail}`);
      error.code = 'BREVO_API_ERROR';
      error.status = response.status;
      throw error;
    }

    console.info('Brevo accepted transactional email', {
      messageId: responseBody.messageId || null,
    });
    return responseBody;
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('Brevo HTTPS email request timed out after 12 seconds.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

const sendEmail = async (message) => {
  if (process.env.BREVO_API_KEY) {
    return sendWithBrevoApi(message);
  }
  // The production Render logs show outbound SMTP connections timing out.
  // Never silently fall back to that unavailable transport in production.
  if (process.env.RENDER || process.env.NODE_ENV === 'production') {
    throw new Error('BREVO_API_KEY is missing. Add a Brevo API key to the Render service environment to enable transactional emails.');
  }
  const transport = createTransport();
  return transport.sendMail(message);
};

const sendVerificationEmail = async (user) => {
  const token = await EmailVerification.createForUser(user.id);
  const verificationUrl = new URL(
    '/verify-email',
    process.env.CLIENT_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173'
  );
  verificationUrl.searchParams.set('token', token);
  const escapedName = user.name.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));

  await sendEmail({
    from: process.env.EMAIL_FROM,
    to: user.email,
    subject: 'Verify your Suq account',
    text: `Hi ${user.name},\n\nVerify your email address to activate your Suq account:\n${verificationUrl.toString()}\n\nThis link expires in one hour.`,
    html: `<p>Hi ${escapedName},</p><p>Verify your email address to activate your Suq account:</p><p><a href="${verificationUrl.toString()}">Verify email address</a></p><p>This link expires in one hour.</p>`,
  });
};

const sendPasswordResetEmail = async (user, token) => {
  const resetUrl = new URL('/reset-password', process.env.CLIENT_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173');
  resetUrl.searchParams.set('token', token);
  const safeName = String(user.name || 'there').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]));
  await sendEmail({
    from: process.env.EMAIL_FROM,
    to: user.email,
    subject: 'Reset your SUQ password',
    text: `Hi ${user.name || 'there'},\n\nWe received a request to reset your SUQ password. Use this link within one hour:\n${resetUrl.toString()}\n\nIf you did not request this, you can ignore this email.`,
    html: `<p>Hi ${safeName},</p><p>We received a request to reset your SUQ password.</p><p><a href="${resetUrl.toString()}">Reset your password</a></p><p>This link expires in one hour. If you did not request this, you can ignore this email.</p>`,
  });
};


const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

const sendContactEmail = async ({ name, email, topic, message }) => {
  const topicLabels = {
    general: 'General question',
    technical: 'Technical support',
    business: 'Business enquiry',
    feedback: 'Feedback and suggestions',
    safety: 'Safety concern',
  };
  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email);
  const safeTopic = escapeHtml(topicLabels[topic] || 'General question');
  const safeMessage = escapeHtml(message).replace(/\r?\n/g, '<br>');
  await sendEmail({
    from: process.env.EMAIL_FROM,
    to: 'suqsupport@gmail.com',
    replyTo: { name, address: email },
    subject: `SUQ contact: ${topicLabels[topic] || 'General question'}`,
    text: `New message from the SUQ contact page\n\nName: ${name}\nEmail: ${email}\nTopic: ${topicLabels[topic] || topic}\n\nMessage:\n${message}`,
    html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#17212b"><h2>New SUQ contact message</h2><p><strong>From:</strong> ${safeName} (<a href="mailto:${safeEmail}">${safeEmail}</a>)</p><p><strong>Topic:</strong> ${safeTopic}</p><div style="padding:16px;background:#f4f7f6;border-radius:12px">${safeMessage}</div></div>`,
  });
};

module.exports = { isSmtpConfigured, sendVerificationEmail, sendPasswordResetEmail, sendWithBrevoApi, sendContactEmail };
