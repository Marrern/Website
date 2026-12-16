const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const app = require('../server');
const db = require('../config/database');
const User = require('../models/User');
const Listing = require('../models/Listing');
const Message = require('../models/Message');
const Favorite = require('../models/Favorite');
const Sale = require('../models/Sale');
const UserNotification = require('../models/UserNotification');
const AuditLog = require('../models/AuditLog');
const ModerationAction = require('../models/ModerationAction');

async function main() {
  try {
    await app.initializeDatabase();

    const suffix = randomUUID();
    const buyerId = randomUUID();
    const sellerId = randomUUID();
    const adminId = randomUUID();
    const listingId = randomUUID();
    const messageId = randomUUID();
    const buyerEmail = `pg-buyer-${suffix}@example.test`;
    const sellerEmail = `pg-seller-${suffix}@example.test`;
    const adminEmail = `pg-admin-${suffix}@example.test`;

    await User.create({ id: buyerId, name: 'PG Buyer', email: buyerEmail, password: 'test-password', location: 'Malta' });
    await User.create({ id: sellerId, name: 'PG Seller', email: sellerEmail, password: 'test-password', location: 'Malta' });
    await User.create({ id: adminId, name: 'PG Admin', email: adminEmail, password: 'test-password', location: 'Malta' });
    await db.prepare('UPDATE users SET is_admin=1 WHERE id=?').run(adminId);

    const category = await CategorySmoke();
    assert.ok(category.length > 0, 'seeded categories should be readable');

    const listing = await Listing.create({
      id: listingId,
      title: 'PostgreSQL integration listing',
      description: 'CI integration smoke test',
      price: 42,
      category_id: null,
      condition: 'used',
      location: 'Malta',
      images: [],
      seller_id: sellerId,
    });
    assert.equal(listing.id, listingId);

    const conversation = await Message.createConversation(listingId, buyerId, sellerId);
    assert.ok(conversation && conversation.id, 'conversation should be created');
    await Message.create({
      id: messageId,
      listing_id: listingId,
      sender_id: buyerId,
      receiver_id: sellerId,
      content: 'PostgreSQL message smoke test',
    });
    assert.equal((await Message.findById(messageId)).content, 'PostgreSQL message smoke test');

    await Favorite.add(buyerId, listingId);
    assert.equal((await Favorite.findByUser(buyerId)).some((item) => item.id === listingId), true);

    const offer = await Sale.createOffer({ listingId, buyerId, sellerId, amount: 40 });
    const accepted = await Sale.respondToOffer(offer.id, sellerId, 'accept');
    assert.equal(accepted.sale.status, 'awaiting_confirmation');
    await Sale.confirmPurchase(accepted.sale.id, sellerId);
    const completed = await Sale.confirmPurchase(accepted.sale.id, buyerId);
    assert.equal(completed.status, 'completed');
    await Sale.createReview({ saleId: completed.id, reviewerId: sellerId, rating: 5, comment: 'PG smoke test' });
    await Sale.createReview({ saleId: completed.id, reviewerId: buyerId, rating: 5, comment: 'PG smoke test' });

    await UserNotification.create({ userId: buyerId, type: 'pg_smoke_test', data: { ok: true } });
    const notifications = await UserNotification.findForUser(buyerId);
    assert.ok(notifications.notifications.some((item) => item.type === 'pg_smoke_test'));

    await ModerationAction.create({
      adminId,
      action: 'pg_smoke_test',
      targetType: 'user',
      targetId: buyerId,
      reason: 'Automated PostgreSQL integration check',
    });
    const recentAudit = await AuditLog.findRecent(20);
    assert.ok(recentAudit.some((item) => item.action === 'pg_smoke_test'));

    const suspended = await User.setSuspended(buyerId, true, 'Automated PostgreSQL integration check');
    assert.equal(Boolean(suspended.is_suspended), true);

    console.log('PostgreSQL integration smoke test passed: startup, users, listings, messaging, favorites, offers, sales, reviews, notifications, audit and moderation.');
  } finally {
    await db.close();
  }
}

async function CategorySmoke() {
  const Category = require('../models/Category');
  return Category.findAll();
}

main().catch((error) => {
  console.error('PostgreSQL integration smoke test failed:', error);
  process.exitCode = 1;
});
