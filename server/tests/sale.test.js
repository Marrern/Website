const assert = require('node:assert/strict');
const { after, test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'suq-sale-test-'));
process.env.DATABASE_PATH = path.join(temporaryDirectory, 'test.sqlite');

const db = require('../config/database');
const Sale = require('../models/Sale');

db.sync.exec(`
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    avatar TEXT
  );
  CREATE TABLE listings (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    seller_id TEXT NOT NULL REFERENCES users(id),
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    sold_at DATETIME
  );
  CREATE TABLE conversations (
    id TEXT PRIMARY KEY,
    listing_id TEXT NOT NULL REFERENCES listings(id),
    buyer_id TEXT NOT NULL REFERENCES users(id),
    seller_id TEXT NOT NULL REFERENCES users(id)
  );
  CREATE TABLE user_notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    actor_id TEXT,
    target_type TEXT,
    target_id TEXT,
    data TEXT NOT NULL
  );
`);
Sale.createTables();

after(() => {
  db.close();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  delete process.env.DATABASE_PATH;
});

test('offers require seller acceptance, mutual completion, and seller-first reviews', async () => {
  db.sync.prepare('INSERT INTO users (id, name) VALUES (?, ?)').run('buyer', 'Buyer');
  db.sync.prepare('INSERT INTO users (id, name) VALUES (?, ?)').run('seller', 'Seller');
  db.sync.prepare('INSERT INTO users (id, name) VALUES (?, ?)').run('other', 'Other');
  db.sync.prepare('INSERT INTO listings (id, title, seller_id) VALUES (?, ?, ?)').run('listing', 'Lamp', 'seller');
  db.sync.prepare('INSERT INTO conversations (id, listing_id, buyer_id, seller_id) VALUES (?, ?, ?, ?)')
    .run('conversation', 'listing', 'buyer', 'seller');

  const offer = Sale.createOffer({
    listingId: 'listing',
    buyerId: 'buyer',
    sellerId: 'seller',
    amount: 25.5,
  });
  assert.equal(offer.status, 'pending');
  assert.throws(() => Sale.respondToOffer(offer.id, 'buyer', 'accept'), { status: 403 });

  const accepted = Sale.respondToOffer(offer.id, 'seller', 'accept');
  assert.equal(accepted.offer.status, 'accepted');
  assert.equal(accepted.sale.status, 'awaiting_confirmation');
  assert.equal(db.sync.prepare('SELECT status FROM listings WHERE id = ?').get('listing').status, 'reserved');
  db.sync.prepare('INSERT INTO conversations (id, listing_id, buyer_id, seller_id) VALUES (?, ?, ?, ?)')
    .run('other-conversation', 'listing', 'other', 'seller');
  assert.throws(() => Sale.createOffer({ listingId: 'listing', buyerId: 'other', sellerId: 'seller', amount: 20 }), { status: 409 });

  const firstConfirmation = Sale.confirmPurchase(accepted.sale.id, 'seller');
  assert.equal(firstConfirmation.status, 'awaiting_confirmation');
  assert.throws(
    () => Sale.createReview({ saleId: accepted.sale.id, reviewerId: 'seller', rating: 5, comment: '' }),
    { status: 409 }
  );

  const completed = Sale.confirmPurchase(accepted.sale.id, 'buyer');
  assert.equal(completed.status, 'completed');
  assert.equal(db.sync.prepare('SELECT status FROM listings WHERE id = ?').get('listing').status, 'sold');
  assert.throws(
    () => Sale.createReview({ saleId: accepted.sale.id, reviewerId: 'buyer', rating: 4, comment: '' }),
    { status: 409 }
  );
  assert.throws(
    () => Sale.createReview({ saleId: accepted.sale.id, reviewerId: 'seller', rating: 6, comment: '' }),
    { status: 400 }
  );

  Sale.createReview({ saleId: accepted.sale.id, reviewerId: 'seller', rating: 5, comment: 'Great buyer' });
  assert.throws(
    () => Sale.createReview({ saleId: accepted.sale.id, reviewerId: 'seller', rating: 5, comment: '' }),
    { status: 409 }
  );
  Sale.createReview({ saleId: accepted.sale.id, reviewerId: 'buyer', rating: 4, comment: 'Smooth sale' });

  const sellerRatings = await Sale.getReviewsForUser('seller');
  assert.equal(sellerRatings.average, 4);
  assert.equal(sellerRatings.count, 1);
  assert.deepEqual({
    rating: sellerRatings.reviews[0].rating,
    comment: sellerRatings.reviews[0].comment,
    reviewer_id: sellerRatings.reviews[0].reviewer_id,
    listing_title: sellerRatings.reviews[0].listing_title,
  }, {
    rating: 4,
    comment: 'Smooth sale',
    reviewer_id: 'buyer',
    listing_title: 'Lamp',
  });
  const buyerRatings = await Sale.getReviewsForUser('buyer');
  assert.equal(buyerRatings.average, 5);
  assert.equal(buyerRatings.count, 1);
});

test('declined offers cannot be accepted and only participants can offer', () => {
  db.sync.prepare('INSERT INTO listings (id, title, seller_id) VALUES (?, ?, ?)').run('listing-2', 'Chair', 'seller');
  db.sync.prepare('INSERT INTO conversations (id, listing_id, buyer_id, seller_id) VALUES (?, ?, ?, ?)')
    .run('conversation-2', 'listing-2', 'buyer', 'seller');

  assert.throws(
    () => Sale.createOffer({ listingId: 'listing-2', buyerId: 'other', sellerId: 'seller', amount: 10 }),
    { status: 404 }
  );
  const offer = Sale.createOffer({
    listingId: 'listing-2',
    buyerId: 'buyer',
    sellerId: 'seller',
    amount: 10,
  });
  assert.equal(Sale.respondToOffer(offer.id, 'seller', 'decline').offer.status, 'declined');
  assert.throws(() => Sale.respondToOffer(offer.id, 'seller', 'accept'), { status: 409 });
});


test('seller counter-offers are saved and can be accepted by the buyer', async () => {
  db.sync.prepare('INSERT INTO listings (id, title, seller_id) VALUES (?, ?, ?)')
    .run('listing-counter', 'Desk', 'seller');
  db.sync.prepare('INSERT INTO conversations (id, listing_id, buyer_id, seller_id) VALUES (?, ?, ?, ?)')
    .run('conversation-counter', 'listing-counter', 'buyer', 'seller');

  const original = Sale.createOffer({
    listingId: 'listing-counter',
    buyerId: 'buyer',
    sellerId: 'seller',
    amount: 20,
  });
  const counter = await Sale.counterOffer(original.id, 'seller', 25);

  assert.equal(db.sync.prepare('SELECT status FROM offers WHERE id = ?').get(original.id).status, 'declined');
  assert.equal(counter.status, 'pending');
  assert.equal(counter.created_by, 'seller');
  assert.equal(counter.amount, 25);

  const notification = db.sync.prepare('SELECT * FROM user_notifications WHERE user_id = ?').get('buyer');
  assert.ok(notification);
  assert.equal(JSON.parse(notification.data).counter_offer, true);
  assert.equal(JSON.parse(notification.data).amount, 25);

  const accepted = Sale.respondToOffer(counter.id, 'buyer', 'accept');
  assert.equal(accepted.offer.status, 'accepted');
  assert.equal(accepted.sale.status, 'awaiting_confirmation');
  assert.equal(db.sync.prepare('SELECT status FROM listings WHERE id = ?').get('listing-counter').status, 'reserved');
});
