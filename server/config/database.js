/**
 * Database access layer.
 *
 * Both interfaces are exported:
 *
 *   // async - the primary path (routes, services, scripts)
 *   const row  = await db.prepare('SELECT * FROM users WHERE id = ?').get(id);
 *   const rows = await db.prepare('SELECT * FROM listings').all();
 *   const { changes } = await db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, id);
 *   await db.transaction(async (tx) => { await tx.prepare('...').run(...); });
 *   await db.ready(); // resolves once the schema exists (PostgreSQL only)
 *
 *   // sync - legacy better-sqlite3 shape still used by the models
 *   const stmt = db.sync.prepare(sql);
 *   stmt.get(...params); stmt.all(...params); stmt.run(...params); stmt.iterate(...params);
 *   db.sync.exec(sql);
 *   const write = db.sync.transaction((...values) => { ... }); write(...values);
 *
 * Query text is always written in the SQLite dialect (`?` placeholders,
 * `INSERT OR IGNORE`, `datetime('now', '+30 days')`, `PRAGMA table_info`).
 * For PostgreSQL the layer rewrites and renumbers it, which keeps a single
 * source of truth for SQL and keeps the SQLite fallback a real escape hatch.
 */
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const env = require('../scripts/env');

// `.env.local` at the repository root holds DATABASE_URL (Neon). Load it through
// the shared loader so the app and the migration/import scripts agree on it.
for (const [key, value] of Object.entries(env)) {
  if (value !== undefined && value !== null) process.env[key] = String(value);
}

dotenv.config();

const USE_POSTGRES = process.env.USE_POSTGRES === 'true';
const DEFAULT_SQLITE_PATH = path.join(__dirname, '../../database.sqlite');

/* ------------------------------------------------------------------ *
 * SQLite dialect -> PostgreSQL translation
 * ------------------------------------------------------------------ */

const PRAGMA_TABLE_INFO = /^\s*PRAGMA\s+(?:table_info|table_xinfo)\s*\(\s*"?([A-Za-z0-9_]+)"?\s*\)\s*;?\s*$/i;
const PRAGMA_ANY = /^\s*PRAGMA\b/i;

const DATE_UNITS_TO_PG = {
  second: 'seconds',
  minute: 'minutes',
  hour: 'hours',
  day: 'days',
  week: 'weeks',
  month: 'months',
  year: 'years',
};

function isSqliteDialect(value) {
  if (typeof value !== 'string') return false;
  return /\bdatetime\s*\(/i.test(value)
    || /\bINSERT\s+OR\s+(IGNORE|REPLACE)\b/i.test(value)
    || /\bPRAGMA\b/i.test(value)
    || /\b(strftime|json_group_array|json_each)\s*\(/i.test(value);
}

function translateDatetimeCall(args) {
  const [base, ...modifiers] = args;
  const baseTrimmed = base.trim();
  const isNow = /^now$/i.test(baseTrimmed);
  const expression = isNow ? 'CURRENT_TIMESTAMP' : baseTrimmed;

  for (const rawModifier of modifiers) {
    const modifier = rawModifier.trim();
    const offset = /^'([+-])\s*(\d+)\s*(seconds?|minutes?|hours?|days?|weeks?|months?|years?)'$/i.exec(modifier);
    if (offset) {
      const [, sign, amount, unit] = offset;
      const pgUnit = DATE_UNITS_TO_PG[unit.toLowerCase().replace(/s$/, '')];
      return `(${expression} ${sign} interval '${amount} ${pgUnit}')`;
    }
    const startOf = /^'start of (day|month|year)'$/i.exec(modifier);
    if (startOf) {
      return `date_trunc('${startOf[1].toLowerCase()}', ${expression})`;
    }
    throw new Error(`Unsupported datetime() modifier for PostgreSQL: ${modifier}`);
  }

  return expression;
}

function splitTopLevelArguments(inner) {
  const args = [];
  let current = '';
  let stringOpen = false;
  let depth = 0;
  for (const char of inner) {
    if (char === "'") stringOpen = !stringOpen;
    if (!stringOpen) {
      if (char === '(') depth += 1;
      if (char === ')') depth -= 1;
      if (char === ',' && depth === 0) {
        args.push(current);
        current = '';
        continue;
      }
    }
    current += char;
  }
  if (current.trim() !== '') args.push(current);
  return args;
}

/** Rewrite functions that only exist in the SQLite dialect. */
function rewriteFunctions(sql) {
  let output = '';
  let index = 0;

  while (index < sql.length) {
    const match = /\bdatetime\s*\(/i.exec(sql.slice(index));
    if (!match) {
      output += sql.slice(index);
      break;
    }
    const start = index + match.index;
    output += sql.slice(index, start);

    // Walk to the matching closing parenthesis, ignoring quoted strings.
    let depth = 0;
    let cursor = start + match[0].length - 1;
    let inString = false;
    for (; cursor < sql.length; cursor += 1) {
      const char = sql[cursor];
      if (char === "'") inString = !inString;
      if (inString) continue;
      if (char === '(') depth += 1;
      else if (char === ')') {
        depth -= 1;
        if (depth === 0) break;
      }
    }

    const inner = sql.slice(start + match[0].length, cursor);
    output += translateDatetimeCall(splitTopLevelArguments(inner));
    index = cursor + 1;
  }

  return output
    .replace(/\bstrftime\s*\(\s*'%s'\s*,\s*([^)]+)\)/gi, 'floor(extract(epoch from $1))::bigint')
    .replace(/\bjson_group_array\s*\(/gi, 'json_agg(')
    .replace(/\bjson_each\s*\(/gi, 'json_array_elements(')
    .replace(/\bGLOB\b/g, 'LIKE');
}

/** Add `LIMIT 1` to a SELECT that is only used through `.get()`. */
function ensureSingleRowLimit(sql) {
  if (!/^\s*SELECT\b/i.test(sql) || /\bLIMIT\b/i.test(sql)) return sql;
  return `${sql.trim().replace(/;\s*$/, '')} LIMIT 1`;
}

/** Convert `?` placeholders into `$1..$n`, leaving strings/comments untouched. */
function toPositional(sql) {
  let output = '';
  let inString = false;
  let inDoubleQuoted = false;
  let inLineComment = false;
  let inBlockComment = false;
  let paramIndex = 0;

  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      output += char;
      if (char === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      output += char;
      if (char === '*' && next === '/') {
        output += next;
        i += 1;
        inBlockComment = false;
      }
      continue;
    }
    if (inString) {
      output += char;
      if (char === "'") inString = false;
      continue;
    }
    if (inDoubleQuoted) {
      output += char;
      if (char === '"') inDoubleQuoted = false;
      continue;
    }

    if (char === '-' && next === '-') {
      inLineComment = true;
      output += char + next;
      i += 1;
      continue;
    }
    if (char === '/' && next === '*') {
      inBlockComment = true;
      output += char + next;
      i += 1;
      continue;
    }
    if (char === "'") {
      inString = true;
      output += char;
      continue;
    }
    if (char === '"') {
      inDoubleQuoted = true;
      output += char;
      continue;
    }
    if (char === '?') {
      paramIndex += 1;
      output += `$${paramIndex}`;
      continue;
    }
    output += char;
  }

  return output;
}

/** Translate one SQLite-dialect statement into the PostgreSQL dialect. */
function toPostgresSql(sql) {
  let text = rewriteFunctions(sql);
  text = text.replace(/\bINSERT\s+OR\s+(IGNORE|REPLACE)\s+INTO\b/gi, 'INSERT INTO');
  text = text.replace(/\bAUTOINCREMENT\b/gi, 'GENERATED BY DEFAULT AS IDENTITY');
  if (/\bINSERT\s+OR\s+/i.test(text)) {
    throw new Error('Unsupported INSERT OR <conflict> clause for PostgreSQL');
  }
  return text;
}

/** `pg` may return booleans for BOOLEAN columns; the app expects 0/1. */
function normalizeRow(row) {
  if (!row || typeof row !== 'object') return row;
  for (const [key, value] of Object.entries(row)) {
    if (typeof value === 'boolean') row[key] = value ? 1 : 0;
  }
  return row;
}

/** `pg` rejects `undefined` parameters; better-sqlite3 rejects booleans. */
function normalizeParams(params) {
  return params.map((value) => {
    if (value === undefined) return null;
    if (typeof value === 'boolean') return value ? 1 : 0;
    return value;
  });
}

/* ------------------------------------------------------------------ *
 * PostgreSQL adapter
 * ------------------------------------------------------------------ */

function createPostgresAdapter(connectionString) {
  const { Pool } = require('pg');
  const pool = new Pool({
    connectionString,
    max: Number(process.env.PG_POOL_MAX || 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
  });
  pool.on('error', (error) => {
    console.error('[postgres] idle client error:', error.message);
  });

  const mapResult = (result, { singleRow = false } = {}) => {
    const rows = result.rows.map(normalizeRow);
    if (!singleRow) return rows;
    if (!rows.length) return null;
    return { ...rows[0], changes: result.rowCount || 0 };
  };

  const runOn = (client, sql, params, options) => {
    if (typeof sql !== 'string') throw new TypeError('SQL statement must be a string');
    const pragma = PRAGMA_TABLE_INFO.exec(sql);
    if (pragma) return existingColumns(pragma[1]);
    if (PRAGMA_ANY.test(sql)) {
      // journal_mode / foreign_keys tuning has no PostgreSQL equivalent.
      return Promise.resolve(options.singleRow ? null : []);
    }
    return client
      .query(toPositional(toPostgresSql(options.singleRow ? ensureSingleRowLimit(sql) : sql)), normalizeParams(params))
      .then((result) => mapResult(result, options));
  };

  /**
   * The schema is owned by the model createTable() helpers, so PostgreSQL gets
   * exactly the same table definitions as the SQLite file. The helpers are run
   * once against a collecting shim and the statements are replayed.
   */
  // Columns are created inline by each model, so the PRAGMA probe only needs to
  // answer "does this column exist" without queuing more ALTER TABLE replay.
  const existingColumns = async (table) => {
    const { rows } = await pool.query(
      'SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1',
      [table],
    );
    return rows.map((row) => ({ cid: 0, name: row.column_name, type: '', notnull: 0, dflt_value: null, pk: 0 }));
  };

  const emptyResult = () => [];

  /**
   * Run every model's createTable() against a recording shim. SQLite returns
   * synchronously, so an async `.all()` would hand a Promise to `.some()` -
   * the shim is synchronous and the recorded statements are replayed after.
   */
  const collectSchema = () => {
    const statements = [];
    const shim = {
      isPostgres: false,
      engine: 'collector',
      prepare: (sql) => ({
        run: (...params) => {
          statements.push({ sql, params });
          return { changes: 0 };
        },
        get: () => null,
        all: () => emptyResult(),
        iterate: () => [],
      }),
      exec: (sql) => {
        for (const statement of String(sql).split(';').map((part) => part.trim()).filter(Boolean)) {
          statements.push({ sql: statement, params: [] });
        }
        return { changes: 0 };
      },
      run: (sql, params = []) => {
        statements.push({ sql, params });
        return { changes: 0 };
      },
      // Models wrap a batch in db.transaction(fn) and immediately invoke it, so
      // run the callback once and hand back a no-op invoker.
      transaction: (fn) => {
        if (typeof fn === 'function') fn();
        return () => {};
      },
      pragma: () => undefined,
    };

    // The models require this module directly and read `.sync` when they call,
    // so swapping the live instance's sync API is enough to capture their DDL.
    const savedSync = db.sync;
    db.sync = shim;
    try {
      for (const modelPath of SCHEMA_MODELS) {
        // eslint-disable-next-line global-require, import/no-dynamic-require
        const model = require(modelPath);
        const init = model.createTables || model.createTable;
        if (typeof init !== 'function') continue;
        init.call(model, shim);
      }
    } finally {
      db.sync = savedSync;
    }
    return statements;
  };

  const replay = async (client, statements) => {
    for (const { sql, params } of statements) {
      if (PRAGMA_TABLE_INFO.test(sql)) continue;
      if (PRAGMA_ANY.test(sql)) continue;
      // Data fixes in createTable() only apply to SQLite migrations; the
      // PostgreSQL schema is built and imported explicitly by the scripts.
      if (/^\s*(UPDATE|DELETE|INSERT)\b/i.test(sql)) continue;
      // eslint-disable-next-line no-await-in-loop
      await client.query(toPositional(toPostgresSql(sql)), normalizeParams(params)).catch((error) => {
        // ADD COLUMN has no IF NOT EXISTS before PostgreSQL 9.6-era syntax; an
        // already-present column means the schema is further along than the
        // model's migration step assumed.
        if (error.code === '42701') return;
        if (error.code === '42P07' || error.code === '42710') return; // table/index exists
        throw error;
      });
    }
  };

  let schemaReady = null;
  const ensureSchema = () => {
    if (schemaReady) return schemaReady;
    schemaReady = (async () => {
      const statements = collectSchema();
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL lock_timeout = '45s'");
        await replay(client, statements);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        schemaReady = null;
        throw error;
      } finally {
        client.release();
      }
    })();
    return schemaReady;
  };

  const prepare = (sql) => ({
    get: async (...params) => {
      await ensureSchema();
      const row = await runOn(pool, sql, params, { singleRow: true });
      return row && Object.keys(row).length ? row : null;
    },
    all: async (...params) => {
      await ensureSchema();
      return runOn(pool, sql, params, { singleRow: false }) || [];
    },
    run: async (...params) => {
      if (PRAGMA_ANY.test(sql)) return { changes: 0 };
      await ensureSchema();
      const result = await pool.query(toPositional(toPostgresSql(sql)), normalizeParams(params));
      return { changes: result.rowCount || 0 };
    },
  });

  const splitStatements = (sql) => sql
    .split(/;\s*(?=(?:[^']*'[^']*')*[^']*$)/)
    .map((statement) => statement.trim())
    .filter(Boolean);

  /**
   * Synchronous API with better-sqlite3's shape, for code that has not been
   * converted to the async interface yet. Writes are queued in order and the
   * whole queue (plus any query issued through the async API) is settled by the
   * returned promise, so callers that do not await still get ordering.
   */
  const savepoints = [];
  const pending = [];
  const enqueue = (factory) => {
    const promise = pool.query('SELECT 1').then(() => factory());
    const tracked = promise.catch(() => {});
    pending.push(tracked);
    tracked.then(() => {
      const index = pending.indexOf(tracked);
      if (index !== -1) pending.splice(index, 1);
    });
    return promise;
  };
  const flush = async () => {
    while (pending.length) {
      // eslint-disable-next-line no-await-in-loop
      await Promise.all(pending.slice());
    }
  };

  const syncRun = (sql, params) => enqueue(() => {
    if (PRAGMA_ANY.test(sql)) return { changes: 0, lastInsertRowid: null };
    return pool.query(toPositional(toPostgresSql(sql)), normalizeParams(params)).then((result) => ({
      changes: result.rowCount || 0,
      lastInsertRowid: result.rows?.[0]?.id ?? null,
    }));
  });

  const sync = {
    prepare: (sql) => {
      const pragma = PRAGMA_TABLE_INFO.exec(sql);
      if (pragma) return { get: () => null, all: () => enqueue(() => existingColumns(pragma[1])), run: () => ({ changes: 0 }) };
      return {
        get: (...params) => enqueue(() => runOn(pool, sql, params, { singleRow: true }).then((row) => (row && Object.keys(row).length ? row : null))),
        all: (...params) => enqueue(() => runOn(pool, sql, params, { singleRow: false }).then((rows) => rows || [])),
        run: (...params) => syncRun(sql, params),
        iterate: (...params) => enqueue(() => runOn(pool, sql, params, { singleRow: false }).then((rows) => rows || [])),
      };
    },
    exec: (sql) => enqueue(async () => {
      for (const statement of splitStatements(sql)) {
        if (PRAGMA_ANY.test(statement)) continue;
        // eslint-disable-next-line no-await-in-loop
        await pool.query(toPositional(toPostgresSql(statement)));
      }
      return { changes: 0 };
    }),
    // better-sqlite3 returns a reusable function; the PostgreSQL version defers
    // the whole body into an ordered queue entry so the savepoints still work.
    transaction: (fn) => function transactionRunner(...args) {
      if (typeof fn !== 'function') throw new TypeError('transaction() expects a function');
      const savepoint = `sp_${savepoints.length}_${Date.now()}`;
      savepoints.push(savepoint);
      return enqueue(async () => {
        const outermost = savepoints[savepoints.length - 1] === savepoint;
        savepoints.pop();
        if (outermost) await pool.query('BEGIN').catch(() => {});
        else await pool.query(`SAVEPOINT ${savepoint}`);
        try {
          const result = await fn(...args);
          if (outermost) await pool.query('COMMIT').catch(() => {});
          else await pool.query(`RELEASE SAVEPOINT ${savepoint}`);
          return result;
        } catch (error) {
          if (outermost) await pool.query('ROLLBACK').catch(() => {});
          else await pool.query(`ROLLBACK TO SAVEPOINT ${savepoint}`).catch(() => {});
          throw error;
        }
      });
    },
    pragma: () => undefined,
  };

  const transaction = async (fn) => {
    await ensureSchema();
    const client = await pool.connect();
    const tx = {
      prepare: (sql) => ({
        get: (...params) => runOn(client, sql, params, { singleRow: true }).then(
          (row) => (row && Object.keys(row).length ? row : null),
        ),
        all: (...params) => runOn(client, sql, params, { singleRow: false }).then((rows) => rows || []),
        run: async (...params) => {
          if (PRAGMA_ANY.test(sql)) return { changes: 0 };
          const result = await client.query(toPositional(toPostgresSql(sql)), normalizeParams(params));
          return { changes: result.rowCount || 0 };
        },
      }),
    };
    try {
      await client.query('BEGIN');
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  };

  return {
    engine: 'postgres',
    isPostgres: true,
    prepare,
    transaction,
    sync,
    all: (sql, params = []) => enqueue(() => pool.query(toPositional(toPostgresSql(sql)), normalizeParams(params)).then((result) => result.rows.map(normalizeRow))),
    flush,
    ready: ensureSchema,
    close: async () => {
      await flush().catch(() => {});
      await pool.end();
    },
    raw: pool,
  };
}

/* ------------------------------------------------------------------ *
 * SQLite adapter (async wrapper with the same interface)
 * ------------------------------------------------------------------ */

function createSqliteAdapter(filename) {
  const Database = require('better-sqlite3');
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const database = new Database(filename);
  database.pragma('journal_mode = WAL');
  database.pragma('foreign_keys = ON');

  const prepare = (sql) => {
    const statement = database.prepare(sql);
    return {
      get: async (...params) => statement.get(...normalizeParams(params)) || null,
      all: async (...params) => statement.all(...normalizeParams(params)),
      run: async (...params) => statement.run(...normalizeParams(params)),
    };
  };

  const transaction = async (fn) => database.transaction(() => fn({ prepare }))();

  const syncPrepare = (sql) => {
    const statement = database.prepare(sql);
    return {
      get: (...params) => statement.get(...normalizeParams(params)) ?? null,
      all: (...params) => statement.all(...normalizeParams(params)),
      run: (...params) => statement.run(...normalizeParams(params)),
      iterate: (...params) => statement.iterate(...normalizeParams(params)),
      raw: statement,
    };
  };

  const syncTransaction = (fn) => database.transaction(fn);

  return {
    engine: 'sqlite',
    isPostgres: false,
    filename,
    prepare,
    transaction,
    sync: {
      prepare: syncPrepare,
      exec: (sql) => database.exec(sql),
      transaction: syncTransaction,
      pragma: (sql) => database.pragma(sql),
      close: () => database.close(),
    },
    all: async (sql, params = []) => database.prepare(sql).all(...normalizeParams(params)),
    flush: async () => {},
    ready: async () => {},
    close: () => database.close(),
    raw: database,
  };
}

/* ------------------------------------------------------------------ *
 * Selection
 * ------------------------------------------------------------------ */

function createDatabase(options = {}) {
  const usePostgres = options.engine
    ? options.engine === 'postgres'
    : USE_POSTGRES;
  if (usePostgres) {
    const connectionString = options.connectionString || process.env.DATABASE_URL;
    if (!connectionString) throw new Error('USE_POSTGRES=true but DATABASE_URL is not set');
    return createPostgresAdapter(connectionString);
  }
  const filename = options.filename
    || (process.env.DATABASE_PATH ? path.resolve(process.env.DATABASE_PATH) : DEFAULT_SQLITE_PATH);
  return createSqliteAdapter(filename);
}

const db = createDatabase();

/* ------------------------------------------------------------------ *
 * Exports (set on the instance so `db.SCHEMA_MODELS` resolves at runtime)
 * ------------------------------------------------------------------ */

const SCHEMA_MODELS = [
  path.resolve(__dirname, '../models/User.js'),
  path.resolve(__dirname, '../models/Category.js'),
  path.resolve(__dirname, '../models/Listing.js'),
  path.resolve(__dirname, '../models/Favorite.js'),
  path.resolve(__dirname, '../models/Message.js'),
  path.resolve(__dirname, '../models/Sale.js'),
  path.resolve(__dirname, '../models/EmailVerification.js'),
  path.resolve(__dirname, '../models/PhoneVerificationRateLimit.js'),
  path.resolve(__dirname, '../models/SavedSearch.js'),
  path.resolve(__dirname, '../models/ListingReport.js'),
  path.resolve(__dirname, '../models/ModerationAction.js'),
  path.resolve(__dirname, '../models/AdminNotification.js'),
  path.resolve(__dirname, '../models/UserNotification.js'),
  path.resolve(__dirname, '../models/AuditLog.js'),
];

module.exports = db;
module.exports.createDatabase = createDatabase;
module.exports.toPostgresSql = toPostgresSql;
module.exports.toPositional = toPositional;
module.exports.isSqliteDialect = isSqliteDialect;
module.exports.SCHEMA_MODELS = SCHEMA_MODELS;
