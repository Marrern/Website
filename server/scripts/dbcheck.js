const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

function parseEnv(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const obj = {};
  for (const line of lines) {
    const idx = line.indexOf('=');
    if (idx > 0) obj[line.slice(0, idx).trim()] = line.slice(idx + 1).trim().replace(/^"|"$/g, '');
  }
  return obj;
}

const env = parseEnv(path.join('c:\\ai', '.env.local'));
console.log('host in URL:', (env.DATABASE_URL.match(/@([^/]+)/) || [])[1]);

const pool = new Pool({ connectionString: env.DATABASE_URL });

(async () => {
  try {
    const info = await pool.query('select current_database() as db, current_schema() as schema, current_user as usr');
    console.log(info.rows[0]);
    const tables = await pool.query(
      "select table_schema, table_name from information_schema.tables where table_schema not in ('pg_catalog','information_schema') order by table_schema, table_name"
    );
    console.log('tables:', tables.rows);
  } catch (e) {
    console.error('ERR', e.message);
  } finally {
    await pool.end();
  }
})();
