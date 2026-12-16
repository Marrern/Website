const db = require('../config/database');

/**
 * Use a real connection-bound transaction on PostgreSQL.
 * The legacy SQLite models are synchronous; when a route awaits those model
 * calls, execute sequentially without returning a Promise from better-sqlite3's
 * synchronous transaction callback.
 */
module.exports = function runTransaction(work) {
  if (typeof work !== 'function') throw new TypeError('Transaction callback is required');
  return db.isPostgres ? db.transaction(work) : Promise.resolve().then(work);
};
