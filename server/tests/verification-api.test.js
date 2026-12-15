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
const sellerToken = jwt.sign({ userId: 'seller', email: 'seller@example.test' }, JWT_SECRET);
const unverifiedEmailToken = jwt.sign({ userId: 'unverified-email', email: 'unverified@example.test' }, JWT_SECRET);

before(async () => {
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
  assert.equal(db.prepare('SELECT is_verified FROM users WHERE id = ?').get('seller').is_verified, 0);

  const start = await request('/users/phone-verification/start', sellerToken, {
    method: 'POST',
    body: JSON.stringify({ phone: '+356 7900 1234' }),
  });
  assert.equal(start.status, 200);
  assert.equal(start.body.phone, '+35679001234');
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /\/Services\/VA-test\/Verifications$/);
  assert.equal(new URLSearchParams(requests[0].options.body).get('To'), '+35679001234');
  assert.equal(db.prepare('SELECT is_verified FROM users WHERE id = ?').get('seller').is_verified, 0);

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
  assert.equal(db.prepare('SELECT is_verified FROM users WHERE id = ?').get('seller').is_verified, 0);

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
