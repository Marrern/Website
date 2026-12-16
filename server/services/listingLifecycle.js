const db = require('../config/database');
const UserNotification = require('../models/UserNotification');

function processListingLifecycle() {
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

    return {
      expiring: expiring.length,
      expired: newlyExpired.length,
      deleted: deleted.changes,
    };
  })();
}

module.exports = processListingLifecycle;
