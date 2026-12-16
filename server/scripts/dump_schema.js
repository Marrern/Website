const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.resolve(__dirname, '..', '..', 'database.sqlite');
const db = new Database(dbPath, { readonly: true });

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all()
  .map((r) => r.name);

for (const table of tables) {
  const count = db.prepare(`SELECT COUNT(*) AS c FROM "${table}"`).get().c;
  console.log(`\n===== ${table} (${count} rows) =====`);
  console.log(db.prepare(`SELECT sql FROM sqlite_master WHERE name = ?`).get(table).sql);
  const indexes = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL")
    .all(table)
    .map((r) => r.sql);
  for (const idx of indexes) console.log(idx + ';');
  const cols = db.prepare(`PRAGMA table_info("${table}")`).all();
  console.log('COLUMNS:', cols.map((c) => `${c.name}:${c.type}${c.notnull ? ' NOT NULL' : ''}${c.dflt_value ? ' DEFAULT ' + c.dflt_value : ''}${c.pk ? ' PK' : ''}`).join(' | '));
}
