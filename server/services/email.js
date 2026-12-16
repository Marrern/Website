const nodemailer = require('nodemailer');
const EmailVerification = require('../models/EmailVerification');

const isSmtpConfigured = () => {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM } = process.env;
  return Boolean(SMTP_HOST && SMTP_PORT && SMTP_USER && SMTP_PASS && EMAIL_FROM);
};

const createTransport = () => {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!isSmtpConfigured()) {
    throw new Error('Email delivery is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and EMAIL_FROM.');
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
  });
};

const sendVerificationEmail = async (user) => {
  const transport = createTransport();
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

  await transport.sendMail({
    from: process.env.EMAIL_FROM,
    to: user.email,
    subject: 'Verify your Suq account',
    text: `Hi ${user.name},\n\nVerify your email address to activate your Suq account:\n${verificationUrl.toString()}\n\nThis link expires in one hour.`,
    html: `<p>Hi ${escapedName},</p><p>Verify your email address to activate your Suq account:</p><p><a href="${verificationUrl.toString()}">Verify email address</a></p><p>This link expires in one hour.</p>`,
  });
};

module.exports = { isSmtpConfigured, sendVerificationEmail };
