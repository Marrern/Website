/**
 * Cross-engine DDL helpers.
 *
 * The models describe their tables once; the helpers below render that
 * description in the dialect of whichever engine is active. SQLite stays an
 * exact match for the deployed file, PostgreSQL gets real TIMESTAMPTZ,
 * DOUBLE PRECISION and ON DELETE semantics from the same definition.
 */
const db = require('./database');

const POSTGRES = db.isPostgres === true;

/** Column types keyed by the SQLite flavour the models were written with. */
const TYPES = POSTGRES
  ? {
    text: 'TEXT',
    integer: 'INTEGER',
    real: 'DOUBLE PRECISION',
    datetime: 'TIMESTAMPTZ',
    id: 'TEXT',
  }
  : {
    text: 'TEXT',
    integer: 'INTEGER',
    real: 'REAL',
    datetime: 'DATETIME',
    id: 'TEXT',
  };

const NOW = 'CURRENT_TIMESTAMP';
/** SQLite's `datetime('now', '+N days')` equivalent in whichever dialect. */
const offsetFromNow = (amount, unit) => (POSTGRES
  ? `(CURRENT_TIMESTAMP + interval '${amount} ${unit}')`
  : `datetime('now', '${amount} ${unit}')`);

const SEVEN_DAYS = offsetFromNow(30, 'days');

/** Column definition helper: `column('name', 'text', { notNull: true })`. */
function column(name, type, options = {}) {
  const {
    primaryKey = false,
    notNull = false,
    unique = false,
    defaultValue,
  } = options;
  let definition = `${name} ${TYPES[type] || type}`;
  if (primaryKey) definition += ' PRIMARY KEY';
  if (notNull) definition += ' NOT NULL';
  if (unique) definition += ' UNIQUE';
  if (defaultValue !== undefined) definition += ` DEFAULT ${defaultValue}`;
  return definition;
}

const reference = (table, columnName = 'id', onDelete) => (POSTGRES
  ? `REFERENCES ${table}(${columnName})${onDelete ? ` ON DELETE ${onDelete}` : ''}`
  : onDelete
    ? `FOREIGN KEY REFERENCES ${table}(${columnName}) ON DELETE ${onDelete}`
    : `FOREIGN KEY REFERENCES ${table}(${columnName})`);

/**
 * Record the statements a model's createTable() produces during the
 * PostgreSQL bootstrap, so DDL can be inspected or replayed by tooling.
 */
function isCollector(connection) {
  return Boolean(connection && typeof connection.collect === 'function');
}

module.exports = {
  POSTGRES,
  NOW,
  SEVEN_DAYS,
  TYPES,
  column,
  reference,
  offsetFromNow,
  isCollector,
};
