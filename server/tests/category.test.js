const assert = require('node:assert/strict');
const { after, test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'suq-category-test-'));
process.env.DATABASE_PATH = path.join(temporaryDirectory, 'test.sqlite');

const db = require('../config/database');
const Category = require('../models/Category');

db.sync.exec(`
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    is_suspended INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE listings (
    id TEXT PRIMARY KEY,
    seller_id TEXT NOT NULL REFERENCES users(id),
    status TEXT NOT NULL,
    category_id TEXT NOT NULL
  );
`);
Category.createTable();

after(() => {
  db.close();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  delete process.env.DATABASE_PATH;
});

test('category defaults can be initialized repeatedly using the async database API', async () => {
  await Category.ensureDefaults();

  const roots = await Category.findAll();
  assert.equal(roots.length, 8);

  const property = await Category.findBySlug('property');
  assert.equal(property.id, 'property');

  const subcategories = await Category.findSubcategories(property.id);
  assert.ok(subcategories.length > 0);
  assert.ok(subcategories.some((category) => category.slug === 'apartments-rent'));

  const apartment = await Category.findById('apartments-rent');
  assert.equal(apartment.parent_id, property.id);
  assert.equal((await Category.findParent(apartment)).id, property.id);

  const categoryCount = db.sync.prepare('SELECT COUNT(*) AS count FROM categories').get().count;
  await Category.ensureDefaults();
  const repeatedCategoryCount = db.sync.prepare('SELECT COUNT(*) AS count FROM categories').get().count;

  assert.equal(repeatedCategoryCount, categoryCount);
});
