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
 *   const stmt = db.sync.prepare('...');
 *
 * Query text is always written in the SQLite dialect and translated for PostgreSQL.
 */
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { AsyncLocalStorage } = require('node:async_hooks');
const env = require('../scripts/env');

for (const [key, value] of Object.entries(env)) {
  if (value !== undefined && value !== null) process.env[key] = String(value);
}

dotenv.config();

const USE_POSTGRES = process.env.USE_POSTGRES === 'true';
const DATABASE_PROVIDER = String(process.env.DATABASE_PROVIDER || '').toLowerCase();
const DEFAULT_SQLITE_PATH = path.join(__dirname, '../../database.sqlite');

const PRAGMA_TABLE_INFO = /^\s*PRAGMA\s+(?:table_info|table_xinfo)\s*\(\s*"?([A-Za-z0-9_]+)"?\s*\)\s*;?\s*$/i;
const PRAGMA_ANY = /^\s*PRAGMA\b/i;

const DATE_UNITS_TO_PG = {
  second: 'seconds', minute: 'minutes', hour: 'hours', day: 'days',
  week: 'weeks', month: 'months', year: 'years',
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
  const expression = /^now$/i.test(baseTrimmed) ? 'CURRENT_TIMESTAMP' : baseTrimmed;
  for (const rawModifier of modifiers) {
    const modifier = rawModifier.trim();
    const offset = /^'([+-])\s*(\d+)\s*(seconds?|minutes?|hours?|days?|weeks?|months?|years?)'$/i.exec(modifier);
    if (offset) {
      const [, sign, amount, unit] = offset;
      const pgUnit = DATE_UNITS_TO_PG[unit.toLowerCase().replace(/s$/, '')];
      return `(${expression} ${sign} interval '${amount} ${pgUnit}')`;
    }
    const startOf = /^'start of (day|month|year)'$/i.exec(modifier);
    if (startOf) return `date_trunc('${startOf[1].toLowerCase()}', ${expression})`;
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
      if (char === ',' && depth === 0) { args.push(current); current = ''; continue; }
    }
    current += char;
  }
  if (current.trim() !== '') args.push(current);
  return args;
}

function rewriteFunctions(sql) {
  let output = '';
  let index = 0;
  while (index < sql.length) {
    const match = /\bdatetime\s*\(/i.exec(sql.slice(index));
    if (!match) { output += sql.slice(index); break; }
    const start = index + match.index;
    output += sql.slice(index, start);
    let depth = 0;
    let cursor = start + match[0].length - 1;
    let inString = false;
    for (; cursor < sql.length; cursor += 1) {
      const char = sql[cursor];
      if (char === "'") inString = !inString;
      if (inString) continue;
      if (char === '(') depth += 1;
      else if (char === ')' && --depth === 0) break;
    }
    output += translateDatetimeCall(splitTopLevelArguments(sql.slice(start + match[0].length, cursor)));
    index = cursor + 1;
  }
  return output
    .replace(/\b([A-Za-z_][A-Za-z0-9_]*\.)?rowid\b/gi, '$1id')
    .replace(/\bstrftime\s*\(\s*'%s'\s*,\s*([^)]+)\)/gi, 'floor(extract(epoch from $1))::bigint')
    .replace(/\bjson_group_array\s*\(/gi, 'json_agg(')
    .replace(/\bjson_each\s*\(/gi, 'json_array_elements(')
    .replace(/\bGLOB\b/g, 'LIKE');
}

function ensureSingleRowLimit(sql) {
  if (!/^\s*SELECT\b/i.test(sql) || /\bLIMIT\b/i.test(sql)) return sql;
  return `${sql.trim().replace(/;\s*$/, '')} LIMIT 1`;
}

function toPositional(sql) {
  let output = '';
  let inString = false, inDoubleQuoted = false, inLineComment = false, inBlockComment = false;
  let paramIndex = 0;
  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i], next = sql[i + 1];
    if (inLineComment) { output += char; if (char === '\n') inLineComment = false; continue; }
    if (inBlockComment) { output += char; if (char === '*' && next === '/') { output += next; i += 1; inBlockComment = false; } continue; }
    if (inString) { output += char; if (char === "'") inString = false; continue; }
    if (inDoubleQuoted) { output += char; if (char === '"') inDoubleQuoted = false; continue; }
    if (char === '-' && next === '-') { inLineComment = true; output += char + next; i += 1; continue; }
    if (char === '/' && next === '*') { inBlockComment = true; output += char + next; i += 1; continue; }
    if (char === "'") { inString = true; output += char; continue; }
    if (char === '"') { inDoubleQuoted = true; output += char; continue; }
    if (char === '?') { paramIndex += 1; output += `$${paramIndex}`; continue; }
    output += char;
  }
  return output;
}

function toPostgresSql(sql) {
  let text = rewriteFunctions(sql);
  text = text.replace(/\bINSERT\s+OR\s+(IGNORE|REPLACE)\s+INTO\b/gi, 'INSERT INTO');
  text = text.replace(/\bAUTOINCREMENT\b/gi, 'GENERATED BY DEFAULT AS IDENTITY');
  if (/\bINSERT\s+OR\s+/i.test(text)) throw new Error('Unsupported INSERT OR <conflict> clause for PostgreSQL');
  return text;
}

function normalizeRow(row) {
  if (!row || typeof row !== 'object') return row;
  for (const [key, value] of Object.entries(row)) if (typeof value === 'boolean') row[key] = value ? 1 : 0;
  return row;
}

function normalizeParams(params) {
  return params.map((value) => value === undefined ? null : (typeof value === 'boolean' ? (value ? 1 : 0) : value));
}

function createPostgresAdapter(connectionString) {
  const { Pool } = require('pg');
  const pool = new Pool({
    connectionString,
    max: Math.max(1, Number(process.env.PG_POOL_MAX || 5)),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
    // Keep TLS encryption for Supabase. Its pooler chain may not be trusted by
    // the Node runtime in some hosting environments. Set PGSSL_REJECT_UNAUTHORIZED=true
    // only when the runtime has the appropriate CA chain installed.
    ssl: process.env.PGSSL === 'false' ? false : {
      rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED === 'true',
    },
  });
  const transactionScope = new AsyncLocalStorage();
  pool.on('error', (error) => console.error('[postgres] idle client error:', error.message));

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
    if (PRAGMA_ANY.test(sql)) return Promise.resolve(options.singleRow ? null : []);
    const activeClient = client || transactionScope.getStore() || pool;
    return activeClient.query(toPositional(toPostgresSql(options.singleRow ? ensureSingleRowLimit(sql) : sql)), normalizeParams(params))
      .then((result) => mapResult(result, options));
  };
  const existingColumns = async (table) => {
    const { rows } = await pool.query(
      'SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1', [table],
    );
    return rows.map((row) => ({ cid: 0, name: row.column_name, type: '', notnull: 0, dflt_value: null, pk: 0 }));
  };
  const emptyResult = () => [];
  const collectSchema = () => {
    const statements = [];
    const shim = {
      isPostgres: false, engine: 'collector',
      prepare: (sql) => ({
        run: (...params) => { statements.push({ sql, params }); return { changes: 0 }; },
        get: () => null, all: () => emptyResult(), iterate: () => [],
      }),
      exec: (sql) => {
        for (const statement of String(sql).split(';').map((part) => part.trim()).filter(Boolean)) statements.push({ sql: statement, params: [] });
        return { changes: 0 };
      },
      run: (sql, params = []) => { statements.push({ sql, params }); return { changes: 0 }; },
      transaction: (fn) => { if (typeof fn === 'function') fn(); return () => {}; },
      pragma: () => undefined,
    };
    const savedSync = db.sync, savedPrepare = db.prepare;
    db.sync = shim; db.prepare = shim.prepare;
    try {
      for (const modelPath of SCHEMA_MODELS) {
        // eslint-disable-next-line global-require, import/no-dynamic-require
        const model = require(modelPath);
        const init = model.createTables || model.createTable;
        if (typeof init === 'function') init.call(model, shim);
      }
    } finally { db.sync = savedSync; db.prepare = savedPrepare; }
    return statements;
  };
  const replay = async (client, statements) => {
    for (const { sql, params } of statements) {
      if (PRAGMA_TABLE_INFO.test(sql) || PRAGMA_ANY.test(sql) || /^\s*(UPDATE|DELETE|INSERT)\b/i.test(sql)) continue;
      // eslint-disable-next-line no-await-in-loop
      await client.query(toPositional(toPostgresSql(sql)), normalizeParams(params)).catch((error) => {
        if (error.code === '42701' || error.code === '42P07' || error.code === '42710') return;
        throw error;
      });
    }
  };
  let schemaReady = null;
  const ensureSchema = () => {
    if (schemaReady) return schemaReady;
    if (DATABASE_PROVIDER === 'supabase') {
      schemaReady = pool.query('SELECT 1 AS ok').then(() => undefined).catch((error) => { schemaReady = null; throw error; });
      return schemaReady;
    }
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
      } finally { client.release(); }
    })();
    return schemaReady;
  };
  const prepare = (sql) => ({
    get: async (...params) => { await ensureSchema(); const row = await runOn(null, sql, params, { singleRow: true }); return row && Object.keys(row).length ? row : null; },
    all: async (...params) => { await ensureSchema(); return runOn(null, sql, params, { singleRow: false }) || []; },
    run: async (...params) => {
      if (PRAGMA_ANY.test(sql)) return { changes: 0 };
      await ensureSchema();
      const result = await (transactionScope.getStore() || pool).query(toPositional(toPostgresSql(sql)), normalizeParams(params));
      return { changes: result.rowCount || 0 };
    },
  });
  const sync = new Proxy({}, {
    get(_target, method) {
      if (method === Symbol.toStringTag) return 'UnsupportedPostgresSyncAPI';
      return () => { throw new Error(`PostgreSQL does not support db.sync.${String(method)}(). Convert all call sites to the async db.prepare()/db.transaction() API before enabling PostgreSQL.`); };
    },
  });
  const flush = async () => {};
  const transaction = async (fn) => {
    await ensureSchema();
    const activeClient = transactionScope.getStore();
    if (activeClient) {
      const nestedTx = { prepare: (sql) => ({
        get: (...params) => runOn(activeClient, sql, params, { singleRow: true }).then((row) => row && Object.keys(row).length ? row : null),
        all: (...params) => runOn(activeClient, sql, params, { singleRow: false }).then((rows) => rows || []),
        run: async (...params) => {
          if (PRAGMA_ANY.test(sql)) return { changes: 0 };
          const result = await activeClient.query(toPositional(toPostgresSql(sql)), normalizeParams(params));
          return { changes: result.rowCount || 0 };
        },
      }) };
      return fn(nestedTx);
    }
    const client = await pool.connect();
    const tx = { prepare: (sql) => ({
      get: (...params) => runOn(client, sql, params, { singleRow: true }).then((row) => row && Object.keys(row).length ? row : null),
      all: (...params) => runOn(client, sql, params, { singleRow: false }).then((rows) => rows || []),
      run: async (...params) => {
        if (PRAGMA_ANY.test(sql)) return { changes: 0 };
        const result = await client.query(toPositional(toPostgresSql(sql)), normalizeParams(params));
        return { changes: result.rowCount || 0 };
      },
    }) };
    try {
      await client.query('BEGIN');
      const result = await transactionScope.run(client, () => fn(tx));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { client.release(); }
  };
  return {
    engine: DATABASE_PROVIDER === 'supabase' ? 'supabase-postgres' : 'postgres',
    provider: DATABASE_PROVIDER || 'postgres', isPostgres: true, prepare, transaction, sync,
    all: (sql, params = []) => prepare(sql).all(...params), flush,
    ready: ensureSchema, close: async () => pool.end(), raw: pool,
  };
}

function createSqliteAdapter(filename) {
  const Database = require('better-sqlite3');
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const database = new Database(filename);
  database.pragma('journal_mode = WAL');
  database.pragma('foreign_keys = ON');
  database.function('regexp_replace', { varargs: true }, (...args) => {
    const [value, pattern, replacement, flags = ''] = args;
    if (value === null || value === undefined) return null;
    return String(value).replace(new RegExp(pattern, String(flags).replace(/[^gimsuy]/g, '')), replacement);
  });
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
  return {
    engine: 'sqlite', isPostgres: false, filename, prepare, transaction,
    sync: {
      prepare: syncPrepare, exec: (sql) => database.exec(sql),
      transaction: (fn) => database.transaction(fn), pragma: (sql) => database.pragma(sql),
      close: () => database.close(),
    },
    all: async (sql, params = []) => database.prepare(sql).all(...normalizeParams(params)),
    flush: async () => {}, ready: async () => {}, close: () => database.close(), raw: database,
  };
}

function createDatabase(options = {}) {
  const usePostgres = options.engine ? options.engine === 'postgres' || options.engine === 'supabase-postgres' : USE_POSTGRES;
  if (usePostgres) {
    const connectionString = options.connectionString || process.env.DATABASE_URL;
    if (!connectionString) throw new Error('USE_POSTGRES=true but DATABASE_URL is not set. Add the Supabase Postgres connection string as a server-only secret.');
    return createPostgresAdapter(connectionString);
  }
  const filename = options.filename || (process.env.DATABASE_PATH ? path.resolve(process.env.DATABASE_PATH) : DEFAULT_SQLITE_PATH);
  return createSqliteAdapter(filename);
}

const db = createDatabase();
const SCHEMA_MODELS = [
  path.resolve(__dirname, '../models/User.js'), path.resolve(__dirname, '../models/Category.js'),
  path.resolve(__dirname, '../models/Listing.js'), path.resolve(__dirname, '../models/Favorite.js'),
  path.resolve(__dirname, '../models/Message.js'), path.resolve(__dirname, '../models/Sale.js'),
  path.resolve(__dirname, '../models/EmailVerification.js'), path.resolve(__dirname, '../models/PhoneVerificationRateLimit.js'),
  path.resolve(__dirname, '../models/SavedSearch.js'), path.resolve(__dirname, '../models/ListingReport.js'),
  path.resolve(__dirname, '../models/ModerationAction.js'), path.resolve(__dirname, '../models/AdminNotification.js'),
  path.resolve(__dirname, '../models/UserNotification.js'), path.resolve(__dirname, '../models/AuditLog.js'),
];
module.exports = db;
module.exports.createDatabase = createDatabase;
module.exports.toPostgresSql = toPostgresSql;
module.exports.toPositional = toPositional;
module.exports.isSqliteDialect = isSqliteDialect;
module.exports.SCHEMA_MODELS = SCHEMA_MODELS;
