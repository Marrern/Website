const db = require('../config/database');
const Listing = require('./Listing');

class Favorite {
  static createTable() {
    db.prepare(`
      CREATE TABLE IF NOT EXISTS favorites (
        user_id TEXT NOT NULL,
        listing_id TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, listing_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE
      )
    `).run();
  }

  static async findByUser(userId) {
    const listings = await db.prepare(`
      SELECT l.*, u.name AS seller_name, u.location AS seller_location,
             u.is_verified AS seller_verified, c.name AS category_name, c.slug AS category_slug,
             parent.name AS parent_category_name, parent.slug AS parent_category_slug,
             f.created_at AS favorited_at
      FROM favorites f
      JOIN listings l ON l.id = f.listing_id
      JOIN users u ON u.id = l.seller_id
      LEFT JOIN categories c ON c.id = l.category_id
      LEFT JOIN categories parent ON parent.id = c.parent_id
      WHERE f.user_id = ? AND l.status = 'active' AND COALESCE(u.is_suspended, 0) = 0
      ORDER BY f.created_at DESC
    `).all(userId);
    return listings.map((listing) => Listing.parseImages(listing));
  }

  static add(userId, listingId) {
    return db.prepare(`
      INSERT INTO favorites (user_id, listing_id)
      VALUES (?, ?)
      ON CONFLICT (user_id, listing_id) DO NOTHING
    `).run(userId, listingId);
  }

  static remove(userId, listingId) {
    return db.prepare('DELETE FROM favorites WHERE user_id = ? AND listing_id = ?')
      .run(userId, listingId);
  }

  static async findUserIdsForListing(listingId) {
    const rows = await db.prepare('SELECT user_id FROM favorites WHERE listing_id = ?').all(listingId);
    return rows.map(({ user_id }) => user_id);
  }
}

module.exports = Favorite;
