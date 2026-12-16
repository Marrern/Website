const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'suq-verification-api-test-'));
process.env.DATABASE_PATH = path.join(temporaryDirectory, 'test.sqlite');
process.env.JWT_SECRET = 'isolated-verification-api-test-secret';
process.env.TWILIO_ACCOUNT_SID = 'AC-test';
process.env.TWILIO_AUTH_TOKEN = 'test-auth-token';
process.env.TWILIO_VERIFY_SERVICE_SID = 'VA-test';

const requests = [];
const originalFetch = global.fetch;
global.fetch = async (url, options) => {
  requests.push({ url: String(url), options });
  if (String(url).endsWith('/Verifications')) {
    return new Response(JSON.stringify({ status: 'pending' }), { status: 201 });
  }
  const code = new URLSearchParams(options.body).get('Code');
  return new Response(JSON.stringify(code === '123456'
    ? { status: 'approved', valid: true }
    : { status: 'pending', valid: false }), { status: 200 });
};

const app = require('../server');
const db = require('../config/database');
const User = require('../models/User');
const Listing = require('../models/Listing');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../middleware/auth');

let server;
let baseUrl;
let previousGoogleEnv = {};
const sellerToken = jwt.sign({ userId: 'seller', email: 'seller@example.test' }, JWT_SECRET);
const unverifiedEmailToken = jwt.sign({ userId: 'unverified-email', email: 'unverified@example.test' }, JWT_SECRET);

before(async () => {
  await app.initializeDatabase();
  // Isolate this suite from server/.env Google OAuth credentials so the
  // "not configured" provider assertions below are deterministic.
  previousGoogleEnv = {
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    CLIENT_URL: process.env.CLIENT_URL,
  };
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  delete process.env.CLIENT_URL;

  User.create({
    id: 'seller',
    name: 'Seller',
    email: 'seller@example.test',
    password: 'secret',
    phone: null,
    location: 'Malta',
  });
  User.create({
    id: 'unverified-email',
    name: 'Unverified Email',
    email: 'unverified@example.test',
    password: 'secret',
    phone: null,
    location: 'Malta',
    email_verified: false,
  });
  Listing.create({
    id: 'listing',
    title: 'Desk',
    description: 'A desk',
    price: 100,
    category_id: null,
    condition: 'used',
    location: 'Malta',
    images: [],
    seller_id: 'seller',
  });
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  db.close();
  global.fetch = originalFetch;
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  delete process.env.DATABASE_PATH;
  delete process.env.JWT_SECRET;
  delete process.env.TWILIO_ACCOUNT_SID;
  delete process.env.TWILIO_AUTH_TOKEN;
  delete process.env.TWILIO_VERIFY_SERVICE_SID;
  Object.entries(previousGoogleEnv).forEach(([key, value]) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  });
});

const request = async (route, token, options = {}) => {
  const response = await originalFetch(`${baseUrl}${route}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  return { status: response.status, body: await response.json() };
};

test('email-unverified accounts cannot access messaging APIs', async () => {
  const response = await request('/messages/conversations', unverifiedEmailToken);
  assert.equal(response.status, 403);
});

test('phone verification grants the seller badge only after provider approval', async () => {
  const invalidNumber = await request('/users/phone-verification/start', sellerToken, {
    method: 'POST',
    body: JSON.stringify({ phone: '7900 1234' }),
  });
  assert.equal(invalidNumber.status, 400);
  assert.equal(requests.length, 0);

  const twilioConfig = {
    accountSid: process.env.TWILIO_ACCOUNT_SID,
    authToken: process.env.TWILIO_AUTH_TOKEN,
    serviceSid: process.env.TWILIO_VERIFY_SERVICE_SID,
  };
  delete process.env.TWILIO_ACCOUNT_SID;
  delete process.env.TWILIO_AUTH_TOKEN;
  delete process.env.TWILIO_VERIFY_SERVICE_SID;
  const notConfigured = await request('/users/phone-verification/start', sellerToken, {
    method: 'POST',
    body: JSON.stringify({ phone: '+356 7900 1234' }),
  });
  process.env.TWILIO_ACCOUNT_SID = twilioConfig.accountSid;
  process.env.TWILIO_AUTH_TOKEN = twilioConfig.authToken;
  process.env.TWILIO_VERIFY_SERVICE_SID = twilioConfig.serviceSid;
  assert.equal(notConfigured.status, 503);
  assert.equal(db.sync.prepare('SELECT is_verified FROM users WHERE id = ?').get('seller').is_verified, 0);

  const start = await request('/users/phone-verification/start', sellerToken, {
    method: 'POST',
    body: JSON.stringify({ phone: '+356 7900 1234' }),
  });
  assert.equal(start.status, 200);
  assert.equal(start.body.phone, '+35679001234');
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /\/Services\/VA-test\/Verifications$/);
  assert.equal(new URLSearchParams(requests[0].options.body).get('To'), '+35679001234');
  assert.equal(db.sync.prepare('SELECT is_verified FROM users WHERE id = ?').get('seller').is_verified, 0);

  const cooldown = await request('/users/phone-verification/start', sellerToken, {
    method: 'POST',
    body: JSON.stringify({ phone: '+356 7900 1234' }),
  });
  assert.equal(cooldown.status, 429);
  assert.equal(requests.length, 1);

  const invalidCode = await request('/users/phone-verification/confirm', sellerToken, {
    method: 'POST',
    body: JSON.stringify({ phone: '+35679001234', code: '000000' }),
  });
  assert.equal(invalidCode.status, 400);
  assert.equal(db.sync.prepare('SELECT is_verified FROM users WHERE id = ?').get('seller').is_verified, 0);

  const verified = await request('/users/phone-verification/confirm', sellerToken, {
    method: 'POST',
    body: JSON.stringify({ phone: '+35679001234', code: '123456' }),
  });
  assert.equal(verified.status, 200);
  assert.equal(verified.body.user.is_verified, 1);
  assert.equal(verified.body.user.phone, '+35679001234');

  const changedPhone = await request('/users/profile', sellerToken, {
    method: 'PUT',
    body: JSON.stringify({ phone: '+356 7900 5678', is_verified: true }),
  });
  assert.equal(changedPhone.status, 200);
  assert.equal(changedPhone.body.user.is_verified, 0);

  const forgedBadge = await request('/users/profile', sellerToken, {
    method: 'PUT',
    body: JSON.stringify({ bio: 'Updated profile', is_verified: true }),
  });
  assert.equal(forgedBadge.status, 200);
  assert.equal(forgedBadge.body.user.is_verified, 0);
});

test('registration requires configured SMTP and never leaks verification links', async () => {
  const invalidPassword = await request('/auth/register', null, {
    method: 'POST',
    body: JSON.stringify({
      name: 'Customer One',
      email: 'customer.one@example.test',
      password: '123',
    }),
  });
  assert.equal(invalidPassword.status, 400);
  assert.equal(invalidPassword.body.message, 'Password must be at least 6 characters');

  const registered = await request('/auth/register', null, {
    method: 'POST',
    body: JSON.stringify({
      name: 'Customer One',
      email: 'Customer.One@Example.test',
      password: 'CustomerPassword123!',
    }),
  });
  assert.equal(registered.status, 503);
  assert.equal(registered.body.accountCreated, true);
  assert.equal(registered.body.email, 'customer.one@example.test');
  assert.equal(registered.body.verificationPath, undefined);
  assert.equal(registered.body.verificationUrl, undefined);

  const duplicate = await request('/auth/register', null, {
    method: 'POST',
    body: JSON.stringify({
      name: 'Customer One',
      email: 'customer.one@example.test',
      password: 'CustomerPassword123!',
    }),
  });
  assert.equal(duplicate.status, 400);
  assert.equal(duplicate.body.message, 'Email already registered');

  const resent = await request('/auth/resend-verification', null, {
    method: 'POST',
    body: JSON.stringify({ email: 'customer.one@example.test' }),
  });
  assert.equal(resent.status, 503);
  assert.equal(resent.body.verificationPath, undefined);
  assert.equal(resent.body.verificationUrl, undefined);
});

test('customer can register, verify email from the delivered email link, and sign in', async () => {
  const nodemailer = require('nodemailer');
  const sentEmails = [];
  const originalCreateTransport = nodemailer.createTransport;
  const previousEnv = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    EMAIL_FROM: process.env.EMAIL_FROM,
  };
  process.env.SMTP_HOST = 'smtp.example.test';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_USER = 'smtp-user';
  process.env.SMTP_PASS = 'smtp-pass';
  process.env.EMAIL_FROM = 'Suq <no-reply@example.test>';
  nodemailer.createTransport = () => ({
    sendMail: async (mail) => {
      sentEmails.push(mail);
      return { messageId: 'test-message-id' };
    },
  });

  try {
    const registered = await request('/auth/register', null, {
      method: 'POST',
      body: JSON.stringify({
        name: 'Customer Two',
        email: 'Customer.Two@Example.test',
        password: 'CustomerPassword123!',
        phone: '+356 7911 2233',
        location: 'Sliema, Malta',
      }),
    });
    assert.equal(registered.status, 201);
    assert.equal(registered.body.email, 'customer.two@example.test');
    assert.equal(registered.body.verificationPath, undefined);
    assert.equal(registered.body.verificationUrl, undefined);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, 'customer.two@example.test');

    const blockedLogin = await request('/auth/login', null, {
      method: 'POST',
      body: JSON.stringify({
        email: 'customer.two@example.test',
        password: 'CustomerPassword123!',
      }),
    });
    assert.equal(blockedLogin.status, 403);
    assert.equal(blockedLogin.body.code, 'EMAIL_NOT_VERIFIED');

    const resent = await request('/auth/resend-verification', null, {
      method: 'POST',
      body: JSON.stringify({ email: 'customer.two@example.test' }),
    });
    assert.equal(resent.status, 200);
    assert.equal(sentEmails.length, 2);

    const tokenMatch = sentEmails[1].text.match(/token=([a-f0-9]{64})/i);
    assert.ok(tokenMatch, 'Verification email should contain a 64-hex token link');

    const verified = await request('/auth/verify-email', null, {
      method: 'POST',
      body: JSON.stringify({ token: tokenMatch[1] }),
    });
    assert.equal(verified.status, 200);

    const login = await request('/auth/login', null, {
      method: 'POST',
      body: JSON.stringify({
        email: 'customer.two@example.test',
        password: 'CustomerPassword123!',
      }),
    });
    assert.equal(login.status, 200);
    assert.ok(login.body.token);
    assert.equal(login.body.user.email, 'customer.two@example.test');
    assert.equal(login.body.user.is_admin, false);
    assert.equal(login.body.user.is_owner, false);

    const me = await request('/auth/me', login.body.token);
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, 'customer.two@example.test');
    assert.equal(me.body.user.email_verified, 1);
  } finally {
    nodemailer.createTransport = originalCreateTransport;
    Object.entries(previousEnv).forEach(([key, value]) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
  }
});

test('Google OAuth signs up verified users, prevents pre-hijacking, and protects against state CSRF', async () => {
  const unconfiguredProviders = await request('/auth/providers');
  assert.equal(unconfiguredProviders.status, 200);
  assert.equal(unconfiguredProviders.body.google, false);

  const unconfiguredStart = await originalFetch(`${baseUrl}/auth/google`, { redirect: 'manual' });
  assert.equal(unconfiguredStart.status, 302);
  assert.match(unconfiguredStart.headers.get('location'), /oauthError=google_not_configured/);

  const previousFetch = global.fetch;
  const previousGoogleEnv = {
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    CLIENT_URL: process.env.CLIENT_URL,
  };
  process.env.GOOGLE_CLIENT_ID = 'google-client-id';
  process.env.GOOGLE_CLIENT_SECRET = 'google-client-secret';
  process.env.CLIENT_URL = 'http://localhost:5173';

  let mockGoogleProfile = {
    sub: 'google-sub-1',
    email: 'Google.Customer@Example.test',
    email_verified: true,
    name: 'Google Customer',
    picture: 'https://example.test/avatar.png',
  };

  global.fetch = async (url, options) => {
    const urlStr = String(url);
    if (urlStr === 'https://oauth2.googleapis.com/token') {
      return new Response(JSON.stringify({ access_token: 'mock-access-token' }), { status: 200 });
    }
    if (urlStr === 'https://openidconnect.googleapis.com/v1/userinfo') {
      return new Response(JSON.stringify(mockGoogleProfile), { status: 200 });
    }
    return previousFetch(url, options);
  };

  try {
    const providers = await request('/auth/providers');
    assert.equal(providers.status, 200);
    assert.equal(providers.body.google, true);

    const start = await originalFetch(`${baseUrl}/auth/google`, { redirect: 'manual' });
    assert.equal(start.status, 302);
    const authLocation = new URL(start.headers.get('location'));
    assert.equal(authLocation.origin, 'https://accounts.google.com');
    const state = authLocation.searchParams.get('state');
    assert.ok(state);
    const setCookie = start.headers.get('set-cookie');
    assert.ok(setCookie);
    const cookiePair = setCookie.split(';')[0];

    // Mismatched CSRF state is rejected
    const badState = await originalFetch(
      `${baseUrl}/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(state)}`,
      { redirect: 'manual' }
    );
    assert.equal(badState.status, 302);
    assert.match(badState.headers.get('location'), /oauthError=google_state_invalid/);

    // Valid callback creates verified Google user and issues one-time exchange code
    const callback = await originalFetch(
      `${baseUrl}/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(state)}`,
      { redirect: 'manual', headers: { Cookie: cookiePair } }
    );
    assert.equal(callback.status, 302);
    const callbackLocation = new URL(callback.headers.get('location'));
    assert.equal(callbackLocation.pathname, '/auth/google/callback');
    const exchangeCode = callbackLocation.searchParams.get('code');
    assert.ok(exchangeCode);

    const exchanged = await request('/auth/google/exchange', null, {
      method: 'POST',
      body: JSON.stringify({ code: exchangeCode }),
    });
    assert.equal(exchanged.status, 200);
    assert.ok(exchanged.body.token);
    assert.equal(exchanged.body.user.email, 'google.customer@example.test');
    assert.equal(exchanged.body.user.auth_provider, 'google');

    // One-time exchange code cannot be reused
    const reused = await request('/auth/google/exchange', null, {
      method: 'POST',
      body: JSON.stringify({ code: exchangeCode }),
    });
    assert.equal(reused.status, 400);

    // Pre-existing unverified local account gets claimed safely and old password is invalidated
    User.create({
      id: 'pre-registered-unverified',
      name: 'Pre Registered',
      email: 'pre.hijack@example.test',
      password: 'attacker-password',
      phone: '',
      location: 'Malta',
      email_verified: false,
    });
    mockGoogleProfile = {
      sub: 'google-sub-2',
      email: 'pre.hijack@example.test',
      email_verified: true,
      name: 'Real Owner',
    };
    const start2 = await originalFetch(`${baseUrl}/auth/google`, { redirect: 'manual' });
    const state2 = new URL(start2.headers.get('location')).searchParams.get('state');
    const cookie2 = start2.headers.get('set-cookie').split(';')[0];
    const callback2 = await originalFetch(
      `${baseUrl}/auth/google/callback?code=auth-code-2&state=${encodeURIComponent(state2)}`,
      { redirect: 'manual', headers: { Cookie: cookie2 } }
    );
    const exchangeCode2 = new URL(callback2.headers.get('location')).searchParams.get('code');
    const exchanged2 = await request('/auth/google/exchange', null, {
      method: 'POST',
      body: JSON.stringify({ code: exchangeCode2 }),
    });
    assert.equal(exchanged2.status, 200);
    assert.equal(exchanged2.body.user.email, 'pre.hijack@example.test');

    const attackerLogin = await request('/auth/login', null, {
      method: 'POST',
      body: JSON.stringify({
        email: 'pre.hijack@example.test',
        password: 'attacker-password',
      }),
    });
    assert.equal(attackerLogin.status, 401);

    // Unverified Google email is rejected
    mockGoogleProfile = {
      sub: 'google-sub-3',
      email: 'unverified.google@example.test',
      email_verified: false,
      name: 'Unverified Google',
    };
    const start3 = await originalFetch(`${baseUrl}/auth/google`, { redirect: 'manual' });
    const state3 = new URL(start3.headers.get('location')).searchParams.get('state');
    const cookie3 = start3.headers.get('set-cookie').split(';')[0];
    const callback3 = await originalFetch(
      `${baseUrl}/auth/google/callback?code=auth-code-3&state=${encodeURIComponent(state3)}`,
      { redirect: 'manual', headers: { Cookie: cookie3 } }
    );
    assert.equal(callback3.status, 302);
    assert.match(callback3.headers.get('location'), /oauthError=google_email_unverified/);
  } finally {
    global.fetch = previousFetch;
    Object.entries(previousGoogleEnv).forEach(([key, value]) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
  }
});
