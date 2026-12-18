const db = require('../config/database');
const UserNotification = require('../models/UserNotification');

function processSqliteListingLifecycle() {
  return db.sync.transaction(() => {
    const expiring = db.sync.prepare(`
      SELECT id, seller_id, title, expires_at
      FROM listings
      WHERE status = 'active'
        AND expiration_notice_sent_at IS NULL
        AND datetime(expires_at) > CURRENT_TIMESTAMP
        AND datetime(expires_at) <= datetime('now', '+3 days')
    `).all();

    expiring.forEach((listing) => {
      UserNotification.create({
        userId: listing.seller_id,
        type: 'listing_expiring',
        targetType: 'listing',
        targetId: listing.id,
        data: { listing_title: listing.title, expires_at: listing.expires_at },
      });
      db.sync.prepare(`
        UPDATE listings
        SET expiration_notice_sent_at = CURRENT_TIMESTAMP
        WHERE id = ? AND expiration_notice_sent_at IS NULL
      `).run(listing.id);
    });

    const newlyExpired = db.sync.prepare(`
      SELECT id, seller_id, title, expires_at
      FROM listings
      WHERE status = 'active' AND datetime(expires_at) <= CURRENT_TIMESTAMP
    `).all();
    newlyExpired.forEach((listing) => {
      db.sync.prepare(`
        UPDATE listings
        SET status = 'expired', expired_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'active'
      `).run(listing.id);
      UserNotification.create({
        userId: listing.seller_id,
        type: 'listing_expired',
        targetType: 'listing',
        targetId: listing.id,
        data: {
          listing_title: listing.title,
          expires_at: listing.expires_at,
          renew_by: db.sync.prepare("SELECT datetime(?, '+3 days') AS renew_by").get(listing.expires_at).renew_by,
        },
      });
    });

    const deleted = db.sync.prepare(`
      UPDATE listings
      SET status = 'deleted', updated_at = CURRENT_TIMESTAMP
      WHERE status = 'expired'
        AND datetime(expires_at, '+3 days') <= CURRENT_TIMESTAMP
    `).run();
    // Listing photos are stored in the images JSON column (currently data URLs).
    // Keep the small listing row so completed sales and reviews retain their references.
    const soldPurged = db.sync.prepare(`
      UPDATE listings
      SET status = 'deleted', images = '[]', updated_at = CURRENT_TIMESTAMP
      WHERE status = 'sold' AND sold_at IS NOT NULL
        AND datetime(sold_at, '+90 days') <= CURRENT_TIMESTAMP
    `).run();

    return { expiring: expiring.length, expired: newlyExpired.length, deleted: deleted.changes, soldPurged: soldPurged.changes };
  })();
}

async function processPostgresListingLifecycle() {
  return db.transaction(async () => {
    const expiring = await db.prepare(`
      SELECT id, seller_id, title, expires_at
      FROM listings
      WHERE status = 'active'
        AND expiration_notice_sent_at IS NULL
        AND expires_at > CURRENT_TIMESTAMP
        AND expires_at <= CURRENT_TIMESTAMP + INTERVAL '3 days'
      ORDER BY expires_at ASC
      FOR UPDATE SKIP LOCKED
    `).all();

    for (const listing of expiring) {
      await UserNotification.create({
        userId: listing.seller_id,
        type: 'listing_expiring',
        targetType: 'listing',
        targetId: listing.id,
        data: { listing_title: listing.title, expires_at: listing.expires_at },
      });
      await db.prepare(`
        UPDATE listings SET expiration_notice_sent_at = CURRENT_TIMESTAMP
        WHERE id = ? AND expiration_notice_sent_at IS NULL
      `).run(listing.id);
    }

    const newlyExpired = await db.prepare(`
      SELECT id, seller_id, title, expires_at
      FROM listings
      WHERE status = 'active' AND expires_at <= CURRENT_TIMESTAMP
      ORDER BY expires_at ASC
      FOR UPDATE SKIP LOCKED
    `).all();

    for (const listing of newlyExpired) {
      await db.prepare(`
        UPDATE listings
        SET status = 'expired', expired_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'active'
      `).run(listing.id);
      const renewBy = new Date(new Date(listing.expires_at).getTime() + 3 * 24 * 60 * 60 * 1000).toISOString();
      await UserNotification.create({
        userId: listing.seller_id,
        type: 'listing_expired',
        targetType: 'listing',
        targetId: listing.id,
        data: {
          listing_title: listing.title,
          expires_at: listing.expires_at,
          renew_by: renewBy,
        },
      });
    }

    const deleted = await db.prepare(`
      UPDATE listings
      SET status = 'deleted', updated_at = CURRENT_TIMESTAMP
      WHERE status = 'expired'
        AND expires_at + INTERVAL '3 days' <= CURRENT_TIMESTAMP
    `).run();
    // Preserve the listing row for sales/review history, but remove its image payloads.
    const soldPurged = await db.prepare(`
      UPDATE listings
      SET status = 'deleted', images = '[]', updated_at = CURRENT_TIMESTAMP
      WHERE status = 'sold' AND sold_at IS NOT NULL
        AND sold_at <= CURRENT_TIMESTAMP - INTERVAL '90 days'
    `).run();

    return {
      expiring: expiring.length,
      expired: newlyExpired.length,
      deleted: deleted.changes,
      soldPurged: soldPurged.changes,
    };
  });
}

function processListingLifecycle() {
  return db.isPostgres ? processPostgresListingLifecycle() : processSqliteListingLifecycle();
}

module.exports = processListingLifecycle;
