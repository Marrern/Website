const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');

class ListingReport {
  static createTable() {
    db.sync.prepare(`
      CREATE TABLE IF NOT EXISTS listing_reports (
        id TEXT PRIMARY KEY,
        listing_id TEXT NOT NULL,
        reporter_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        details TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        moderator_id TEXT,
        moderator_note TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (listing_id, reporter_id),
        FOREIGN KEY (reporter_id) REFERENCES users(id)
      )
    `).run();
    db.sync.prepare('CREATE INDEX IF NOT EXISTS idx_listing_reports_status_created ON listing_reports(status, created_at)').run();
  }

  static create({ listingId, reporterId, reason, details }) {
    const id = uuidv4();
    db.sync.prepare(`
      INSERT INTO listing_reports (id, listing_id, reporter_id, reason, details)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, listingId, reporterId, reason, details || null);
    return db.sync.prepare('SELECT * FROM listing_reports WHERE id = ?').get(id);
  }

  static findAll(status = 'pending') {
    const validStatus = ['pending', 'dismissed', 'actioned'].includes(status) ? status : 'pending';
    return db.sync.prepare(`
      SELECT r.*, l.title AS listing_title, l.status AS listing_status,
             l.seller_id, seller.name AS seller_name,
             reporter.name AS reporter_name, reporter.email AS reporter_email,
             moderator.name AS moderator_name
      FROM listing_reports r
      LEFT JOIN listings l ON l.id = r.listing_id
      LEFT JOIN users seller ON seller.id = l.seller_id
      JOIN users reporter ON reporter.id = r.reporter_id
      LEFT JOIN users moderator ON moderator.id = r.moderator_id
      WHERE r.status = ?
      ORDER BY r.created_at ASC
      LIMIT 200
    `).all(validStatus);
  }

  static findForListing(listingId) {
    return db.sync.prepare(`
      SELECT r.*, reporter.name AS reporter_name, reporter.email AS reporter_email,
             moderator.name AS moderator_name
      FROM listing_reports r
      LEFT JOIN users reporter ON reporter.id = r.reporter_id
      LEFT JOIN users moderator ON moderator.id = r.moderator_id
      WHERE r.listing_id = ?
      ORDER BY r.created_at DESC
      LIMIT 50
    `).all(listingId);
  }

  static findById(id) {
    return db.sync.prepare('SELECT * FROM listing_reports WHERE id = ?').get(id);
  }

  static resolve(id, moderatorId, status, note) {
    return db.sync.prepare(`
      UPDATE listing_reports
      SET status = ?, moderator_id = ?, moderator_note = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = 'pending'
    `).run(status, moderatorId, note || null, id);
  }
}

module.exports = ListingReport;
