const assert = require('node:assert/strict');
const { after, test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'suq-favorite-test-'));
process.env.DATABASE_PATH = path.join(temporaryDirectory, 'test.sqlite');

const db = require('../config/database');
const Favorite = require('../models/Favorite');

db.sync.exec([
  'CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT, location TEXT, is_verified INTEGER DEFAULT 0, is_suspended INTEGER DEFAULT 0)',
  'CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL, parent_id TEXT)',
  'CREATE TABLE listings (id TEXT PRIMARY KEY, title TEXT NOT NULL, seller_id TEXT NOT NULL REFERENCES users(id), category_id TEXT REFERENCES categories(id), status TEXT NOT NULL, images TEXT, vehicle_details TEXT, attributes TEXT)',
].join(';'));
Favorite.createTable();

after(() => {
  db.close();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  delete process.env.DATABASE_PATH;
});

test('favorites use async queries, ignore duplicates, and return parsed active listings', async () => {
  db.sync.prepare('INSERT INTO users (id, name, location, is_verified) VALUES (?, ?, ?, ?)')
    .run('seller', 'Seller', 'Sliema', 1);
  db.sync.prepare('INSERT INTO users (id, name, location, is_verified) VALUES (?, ?, ?, ?)')
    .run('buyer', 'Buyer', 'Valletta', 0);
  db.sync.prepare('INSERT INTO categories (id, name, slug) VALUES (?, ?, ?)')
    .run('cars', 'Cars', 'cars');
  db.sync.prepare('INSERT INTO listings (id, title, seller_id, category_id, status, images, vehicle_details) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run('listing-1', 'Toyota Yaris', 'seller', 'cars', 'active', '["/uploads/car.jpg"]', '{"make":"Toyota"}');

  const firstAdd = await Favorite.add('buyer', 'listing-1');
  const secondAdd = await Favorite.add('buyer', 'listing-1');
  assert.equal(firstAdd.changes, 1);
  assert.equal(secondAdd.changes, 0);

  assert.deepEqual(await Favorite.findUserIdsForListing('listing-1'), ['buyer']);

  const favorites = await Favorite.findByUser('buyer');
  assert.equal(favorites.length, 1);
  assert.equal(favorites[0].title, 'Toyota Yaris');
  assert.deepEqual(favorites[0].images, ['/uploads/car.jpg']);
  assert.deepEqual(favorites[0].vehicle_details, { make: 'Toyota' });
  assert.equal(favorites[0].seller_name, 'Seller');

  await Favorite.remove('buyer', 'listing-1');
  assert.deepEqual(await Favorite.findByUser('buyer'), []);
  assert.deepEqual(await Favorite.findUserIdsForListing('listing-1'), []);
});
