/**
 * One-off codemod for the route layer.
 *
 * Handlers were written against better-sqlite3 and immediately invoke a
 * transaction:
 *
 *   const user = db.sync.transaction(() => {
 *     const created = User.create({ ... });
 *     return created;
 *   })();
 *
 * The body stays synchronous, so the fix is to await the invoker and make the
 * enclosing handler async:
 *
 *   const user = await db.sync.transaction(async () => { ... })();
 *
 * `db.sync.transaction(fn)` still returns a function that runs `fn` and
 * resolves with its value, so `await ... ()` is all that is required.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILES = ['auth.js', 'messages.js', 'admin.js', 'listings.js']
  .map((name) => path.join(ROOT, 'routes', name))
  .filter((file) => fs.existsSync(file));

const HANDLER = /router\.(get|post|put|patch|delete)\(/;
const CLOSE = /^\s*\}\)\(\);\s*$/;

let changed = 0;
for (const file of FILES) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  let touched = 0;

  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].includes('db.sync.transaction(')) continue;

    let close = i;
    while (close < lines.length && !CLOSE.test(lines[close])) close += 1;
    if (close >= lines.length) continue;

    // Await the immediately-invoked transaction.
    lines[i] = lines[i].replace('= db.sync.transaction(', '= await db.sync.transaction(');
    lines[close] = lines[close].replace('})();', '})();');

    // Find the enclosing handler and make it async (it lives above the
    // transaction opening, so walk backwards to the nearest router.* call).
    for (let k = i; k >= 0; k -= 1) {
      if (!HANDLER.test(lines[k])) continue;
      if (!/\basync\b/.test(lines[k])) {
        lines[k] = lines[k].replace(/\(req, res\) =>/, 'async (req, res) =>');
      }
      break;
    }
    touched += 1;
  }

  if (touched) {
    fs.writeFileSync(file, lines.join('\n'));
    changed += 1;
    console.log(`updated ${path.relative(ROOT, file)} (${touched} transaction call(s))`);
  }
}
console.log(`${changed} file(s) updated`);
