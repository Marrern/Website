const assert = require('node:assert/strict');
const { after, test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'suq-phone-rate-test-'));
process.env.DATABASE_PATH = path.join(temporaryDirectory, 'test.sqlite');

const db = require('../config/database');
const PhoneVerificationRateLimit = require('../models/PhoneVerificationRateLimit');

db.sync.exec([
  'CREATE TABLE users (id TEXT PRIMARY KEY)',
].join(';'));
db.sync.prepare('INSERT INTO users (id) VALUES (?)').run('user-1');
PhoneVerificationRateLimit.createTable();

after(() => {
  db.close();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  delete process.env.DATABASE_PATH;
});

test('phone verification cooldown is stored and calculated asynchronously', async () => {
  assert.equal(await PhoneVerificationRateLimit.secondsUntilNextRequest('user-1'), 0);

  await PhoneVerificationRateLimit.recordSent('user-1');
  const remaining = await PhoneVerificationRateLimit.secondsUntilNextRequest('user-1');
  assert.ok(remaining > 0 && remaining <= 60);

  await PhoneVerificationRateLimit.recordSent('user-1');
  const refreshed = await PhoneVerificationRateLimit.secondsUntilNextRequest('user-1');
  assert.ok(refreshed > 0 && refreshed <= 60);
});
