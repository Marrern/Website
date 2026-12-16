const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');

class AdminNotification {
  static createTable() {
    db.sync.prepare(`
      CREATE TABLE IF NOT EXISTS admin_notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL,
        target_type TEXT,
        target_id TEXT,
        summary TEXT NOT NULL,
        read_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `).run();
    db.sync.prepare('CREATE INDEX IF NOT EXISTS idx_admin_notifications_user_read_created ON admin_notifications(user_id, read_at, created_at DESC)').run();
  }

  static createForAdmins({ type, targetType, targetId, summary }) {
    const admins = db.sync.prepare('SELECT id FROM users WHERE is_admin = 1 AND COALESCE(is_suspended, 0) = 0').all();
    const insert = db.prepare(`
      INSERT INTO admin_notifications (id, user_id, type, target_type, target_id, summary)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    admins.forEach(({ id }) => {
      insert.run(uuidv4(), id, type, targetType || null, targetId || null, summary);
    });
  }

  static findForUser(userId, limit = 30) {
    const notifications = db.sync.prepare(`
      SELECT id, type, target_type, target_id, summary, read_at, created_at
      FROM admin_notifications
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?
    `).all(userId, limit);
    const unreadCount = db.sync.prepare(`
      SELECT COUNT(*) AS count
      FROM admin_notifications
      WHERE user_id = ? AND read_at IS NULL
    `).get(userId).count;
    return { notifications, unreadCount };
  }

  static markRead(id, userId) {
    db.sync.prepare(`
      UPDATE admin_notifications
      SET read_at = CURRENT_TIMESTAMP
      WHERE id = ? AND user_id = ? AND read_at IS NULL
    `).run(id, userId);
    return db.sync.prepare(`
      SELECT id, type, target_type, target_id, summary, read_at, created_at
      FROM admin_notifications
      WHERE id = ? AND user_id = ?
    `).get(id, userId);
  }

  static markAllRead(userId) {
    return db.sync.prepare(`
      UPDATE admin_notifications
      SET read_at = CURRENT_TIMESTAMP
      WHERE user_id = ? AND read_at IS NULL
    `).run(userId);
  }
}

module.exports = AdminNotification;
