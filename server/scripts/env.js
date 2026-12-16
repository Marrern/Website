const fs = require('fs');
const path = require('path');

// Minimal .env parser (no dependency on dotenv being hoisted).
function parseEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const obj = {};
  for (const rawLine of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    obj[key] = value;
  }
  return obj;
}

const candidates = [
  path.resolve(__dirname, '../../../.env.local'),
  path.resolve(__dirname, '../../.env.local'),
  path.resolve(__dirname, '../../.env'),
];

let env = {};
for (const file of candidates) {
  const parsed = parseEnvFile(file);
  if (!env.DATABASE_URL && parsed.DATABASE_URL) env = { ...parsed, ...env };
  else env = { ...parsed, ...env };
}

module.exports = { ...env, ...process.env };
