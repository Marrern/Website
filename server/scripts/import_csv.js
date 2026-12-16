const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { from: copyFrom } = require('pg-copy-streams');
const env = require('./env');

/**
 * Parse the 1-line header of a CSV so COPY knows which columns the file
 * actually carries. The SQLite dump omits trailing NULLs, so rows are often
 * shorter than the header - COPY needs explicit column names or it misaligns.
 */
function readHeader(file) {
  const head = fs.readFileSync(file, 'utf8').split(/\r?\n/, 1)[0] || '';
  return head
    .split(',')
    .map((name) => name.trim().replace(/^"|"$/g, ''))
    .filter(Boolean);
}

/** True when a CSV row does not have `columnCount` fields. */
function countFields(line) {
  let fields = 1;
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') i += 1;
      else inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      fields += 1;
    }
  }
  return fields;
}

/**
 * Validate the row shape before streaming. COPY would silently shift values
 * into the wrong columns, so a mismatch is a hard error instead.
 */
function checkRows(file, body, columnCount) {
  const lines = body.replace(/\r\n/g, '\n').split('\n').filter((line) => line.trim() !== '');
  const bad = [];
  lines.forEach((line, index) => {
    const fields = countFields(line);
    if (fields !== columnCount) bad.push(`line ${index + 2} has ${fields}/${columnCount} fields`);
  });
  if (bad.length) {
    throw new Error(`${path.basename(file)}: ${bad.length} malformed row(s) - ${bad.slice(0, 5).join('; ')}`);
  }
  return lines;
}

if (!env.DATABASE_URL) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

// Parent-before-child order so foreign keys resolve.
const tables = [
  'users',
  'categories',
  'listings',
  'conversations',
  'messages',
  'favorites',
  'offers',
  'sales',
  'reviews',
  'saved_searches',
  'listing_reports',
  'moderation_actions',
  'admin_notifications',
  'user_notifications',
  'audit_logs',
  'email_verification_tokens',
  'phone_verification_rate_limits',
];

const csvDir = path.join(__dirname, 'csv');
const truncate = process.argv.includes('--fresh');

const pool = new Pool({ connectionString: env.DATABASE_URL });

(async () => {
  const client = await pool.connect();
  const report = [];
  try {
    if (truncate) {
      for (const table of [...tables].reverse()) {
        await client.query(`TRUNCATE TABLE "${table}" CASCADE`);
      }
      console.log('Truncated existing tables');
    }

    await client.query('BEGIN');
    await client.query('SET CONSTRAINTS ALL DEFERRED');

    for (const table of tables) {
      const file = path.join(csvDir, table + '.csv');
      if (!fs.existsSync(file)) {
        report.push(`${table}: SKIPPED (no csv)`);
        continue;
      }
      const columns = readHeader(file);
      const text = fs.readFileSync(file, 'utf8');
      const body = text.replace(/\r\n/g, '\n').split('\n').slice(1).join('\n');
      if (!body.trim()) {
        report.push(`${table}: 0 rows (empty)`);
        continue;
      }
      const lines = checkRows(file, body, columns.length);
      const columnList = columns.map((name) => `"${name}"`).join(', ');
      const payload = lines.join('\n') + '\n';
      await new Promise((resolve, reject) => {
        const stream = client.query(
          copyFrom(
            `COPY "${table}" (${columnList}) FROM STDIN WITH (FORMAT csv, HEADER false, NULL '')`
          )
        );
        stream.on('error', reject);
        stream.on('finish', resolve);
        stream.end(payload);
      });
      const { rows } = await client.query(`SELECT COUNT(*)::int AS c FROM "${table}"`);
      report.push(`${table}: ${rows[0].c} rows`);
    }

    await client.query('COMMIT');
    console.log(report.join('\n'));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Import failed:', err.message, err.detail || '', err.where || '');
    console.log(report.join('\n'));
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
