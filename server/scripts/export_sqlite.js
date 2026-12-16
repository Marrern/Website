const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const dbPath = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.resolve(__dirname, '..', '..', 'database.sqlite');
const db = new Database(dbPath, { readonly: true });
const outDir = path.join(__dirname, 'csv');
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

function csvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  return /[",\n\r]/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str;
}

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all()
  .map((r) => r.name);

const summary = [];
for (const table of tables) {
  const rows = db.prepare(`SELECT * FROM "${table}"`).all();
  const headers = rows.length ? Object.keys(rows[0]) : db.prepare(`PRAGMA table_info("${table}")`).all().map((c) => c.name);
  const lines = [headers.join(',')].concat(rows.map((row) => headers.map((h) => csvCell(row[h])).join(',')));
  fs.writeFileSync(path.join(outDir, table + '.csv'), lines.join('\n') + '\n');
  summary.push(`${table}: ${rows.length} rows`);
}
console.log(summary.join('\n'));
