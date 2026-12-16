/**
 * One-off codemod: the models and remaining routes use the synchronous
 * better-sqlite3 shape (`db.prepare(sql).get()`, `db.transaction(fn)(...)`).
 * The database layer exposes that shape as `db.sync`, so this rewrites the
 * call sites:
 *
 *   const db = require('../config/database');      ->  ....sync;
 *   const stmt = db.prepare(...)                   ->  const stmt = db.sync.prepare(...)
 *   db.transaction(...)()                          ->  db.sync.transaction(...)()
 *
 * Chains such as `db.prepare('...').all()` are detected by scanning the
 * statement around `db.prepare(` and finding a terminal `.get( .all( .run(
 * before the closing parenthesis.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILES = [
  ...fs.readdirSync(path.join(ROOT, 'models'))
    .filter((name) => name.endsWith('.js'))
    .map((name) => path.join(ROOT, 'models', name)),
  path.join(ROOT, 'routes', 'admin.js'),
  path.join(ROOT, 'routes', 'listings.js'),
  path.join(ROOT, 'services', 'listingLifecycle.js'),
  path.join(ROOT, 'seeders', 'seed-igaming-jobs.js'),
  path.join(ROOT, 'seeders', 'seed.js'),
];

const TERMINALS = ['.get(', '.all(', '.run(', '.iterate('];
const REQUIRE_LINE = /const db = require\('(\.\.\/config\/database)'\)(?:\.sync)?;/;
const REQUIRE_PLAIN = "const db = require('$1');";
const REQUIRE_SYNC = "const db = require('$1').sync;";

/** Find the end of a balanced call that opens at `open` (index of '('). */
function findCallEnd(text, open) {
  let depth = 0;
  let inString = null;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = open; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];

    if (inLineComment) {
      if (char === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (char === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inString) {
      if (char === '\\') i += 1;
      else if (char === inString) inString = null;
      continue;
    }
    if (inTemplate) {
      if (char === '\\') i += 1;
      else if (char === '`') inTemplate = false;
      continue;
    }
    if (char === '/' && next === '/') {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (char === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (char === "'" || char === '"') {
      inString = char;
      continue;
    }
    if (char === '`') {
      inTemplate = true;
      continue;
    }
    if (char === '(') depth += 1;
    else if (char === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  throw new Error('Unbalanced parentheses');
}

/** True when the `db.prepare(` call at `start` is chained to a terminal. */
function isChained(text, start) {
  const open = text.indexOf('(', start);
  const end = findCallEnd(text, open);
  const tail = text.slice(end + 1, end + 40);
  return TERMINALS.some((terminal) => tail.trimStart().startsWith(terminal));
}

let changed = 0;
for (const file of FILES) {
  if (!fs.existsSync(file)) continue;
  const original = fs.readFileSync(file, 'utf8');
  // Normalise the require line first so re-running the codemod is a no-op
  // instead of stacking `db.sync.sync`. It is re-added at the end.
  let text = original.replace(REQUIRE_LINE, REQUIRE_PLAIN);

  let index = text.indexOf('db.prepare(');
  let out = '';
  let cursor = 0;
  while (index !== -1) {
    if (isChained(text, index)) {
      out += `${text.slice(cursor, index)}db.sync.prepare(`;
      cursor = index + 'db.prepare('.length;
    }
    index = text.indexOf('db.prepare(', index + 'db.prepare('.length);
  }
  out += text.slice(cursor);
  text = out;

  text = text.replace(/db\.transaction\(/g, 'db.sync.transaction(');
  text = text.replace(REQUIRE_PLAIN, REQUIRE_SYNC);

  if (text !== original) {
    fs.writeFileSync(file, text);
    changed += 1;
    console.log('updated', path.relative(ROOT, file));
  }
}
console.log(`${changed} file(s) updated`);
