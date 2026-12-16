/* Temporary diagnostic: does the sync API survive module loading? */
const path = require('path');
process.env.DATABASE_PATH = path.join(require('node:os').tmpdir(), 'suq-probe.sqlite');

const db = require('../config/database');
console.log('engine:', db.engine, 'sync:', typeof db.sync, db.sync && Object.keys(db.sync));

const Sale = require('../models/Sale');
console.log('Sale loaded, sync still:', typeof db.sync);
console.log('modules:', Object.keys(require.cache).filter((key) => key.includes(`server${path.sep}config`)));

console.log('sync keys after models:', db.sync && Object.keys(db.sync));
try {
  Sale.createTables();
  console.log('createTables ok');
} catch (error) {
  console.error('createTables failed:', error.message);
}
