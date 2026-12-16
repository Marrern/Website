const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'suq-postgres-safety-'));
process.env.DATABASE_PATH = path.join(temporaryDirectory, 'sqlite-test.sqlite');
const db = require('../config/database');

test('PostgreSQL adapter rejects the legacy synchronous API', async () => {
  const postgres = db.createDatabase({
    engine: 'postgres',
    connectionString: 'postgres://suq:suq@127.0.0.1:5432/suq_test',
  });

  try {
    assert.throws(
      () => postgres.sync.prepare('SELECT 1'),
      /PostgreSQL does not support db\.sync\.prepare/
    );
    assert.throws(
      () => postgres.sync.transaction(() => {}),
      /PostgreSQL does not support db\.sync\.transaction/
    );
  } finally {
    await postgres.close();
  }
});

test('application startup fails closed when PostgreSQL is unreachable', () => {
  const serverPath = path.resolve(__dirname, '../server.js');
  const childSource = `
    const app = require(${JSON.stringify(serverPath)});
    app.initializeDatabase().then(
      () => process.exit(2),
      (error) => {
        const refused = error.code === 'ECONNREFUSED'
          || /ECONNREFUSED/.test(error.message || '')
          || (Array.isArray(error.errors) && error.errors.some((item) => item.code === 'ECONNREFUSED'));
        if (!refused) {
          console.error(error);
          process.exit(3);
        }
        process.exit(0);
      }
    );
  `;
  const child = spawnSync(process.execPath, ['-e', childSource], {
    cwd: path.resolve(__dirname, '..'),
    encoding: 'utf8',
    env: {
      ...process.env,
      USE_POSTGRES: 'true',
      DATABASE_PROVIDER: 'supabase',
      DATABASE_URL: 'postgres://suq:suq@127.0.0.1:1/suq_test',
      DATABASE_PATH: path.join(temporaryDirectory, 'postgres-guard.sqlite'),
    },
  });

  assert.equal(child.status, 0, child.stderr || child.stdout || 'PostgreSQL connectivity check did not run');
});
