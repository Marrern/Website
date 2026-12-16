const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');

class UserNotification {
  static createTable() {
    db.sync.prepare(`
      CREATE TABLE IF NOT EXISTS user_notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL,
        actor_id TEXT,
        target_type TEXT,
        target_id TEXT,
        data TEXT NOT NULL DEFAULT '{}',
        read_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
      )
    `).run();
    db.sync.prepare('CREATE INDEX IF NOT EXISTS idx_user_notifications_user_created ON user_notifications(user_id, created_at DESC)').run();
    db.sync.prepare('CREATE INDEX IF NOT EXISTS idx_user_notifications_user_unread ON user_notifications(user_id, read_at)').run();
  }

  static create({ userId, type, actorId, targetType, targetId, data = {} }) {
    const id = uuidv4();
    db.sync.prepare(`
      INSERT INTO user_notifications (id, user_id, type, actor_id, target_type, target_id, data)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      userId,
      type,
      actorId || null,
      targetType || null,
      targetId || null,
      JSON.stringify(data)
    );
    return id;
  }

  static findForUser(userId, limit = 30) {
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
    const rows = db.sync.prepare(`
      SELECT n.id, n.type, n.actor_id, n.target_type, n.target_id, n.data,
             n.read_at, n.created_at, actor.name AS actor_name,
             listing.title AS listing_title
      FROM user_notifications n
      LEFT JOIN users actor ON actor.id = n.actor_id
      LEFT JOIN listings listing ON n.target_type = 'listing' AND listing.id = n.target_id
      WHERE n.user_id = ?
      ORDER BY n.created_at DESC, n.rowid DESC
      LIMIT ?
    `).all(userId, safeLimit);
    const unreadCount = db.sync.prepare(`
      SELECT COUNT(*) AS count
      FROM user_notifications
      WHERE user_id = ? AND read_at IS NULL
    `).get(userId).count;
    return {
      notifications: rows.map((row) => ({
        ...row,
        data: JSON.parse(row.data || '{}'),
      })),
      unreadCount,
    };
  }

  static markRead(id, userId) {
    db.sync.prepare(`
      UPDATE user_notifications
      SET read_at = CURRENT_TIMESTAMP
      WHERE id = ? AND user_id = ? AND read_at IS NULL
    `).run(id, userId);
    const notification = db.sync.prepare(`
      SELECT id, type, actor_id, target_type, target_id, data, read_at, created_at
      FROM user_notifications
      WHERE id = ? AND user_id = ?
    `).get(id, userId);
    return notification ? { ...notification, data: JSON.parse(notification.data || '{}') } : null;
  }

  static markAllRead(userId) {
    return db.sync.prepare(`
      UPDATE user_notifications
      SET read_at = CURRENT_TIMESTAMP
      WHERE user_id = ? AND read_at IS NULL
    `).run(userId);
  }
}

module.exports = UserNotification;
