const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');

class AuditLog {
  static createTable() {
    db.prepare(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT,
        action TEXT NOT NULL,
        target_type TEXT,
        target_id TEXT,
        summary TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
      )
    `).run();
    db.prepare('CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC)').run();
    db.prepare(`
      INSERT OR IGNORE INTO audit_logs (id, actor_id, action, target_type, target_id, summary, created_at)
      SELECT id, admin_id, action, target_type, target_id, COALESCE(reason, action), created_at
      FROM moderation_actions
    `).run();
  }

  static record({ id = uuidv4(), actorId, action, targetType, targetId, summary, notificationType = 'audit' }) {
    const record = db.transaction(() => {
      db.prepare(`
        INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, summary)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(id, actorId || null, action, targetType || null, targetId || null, summary);

      const AdminNotification = require('./AdminNotification');
      AdminNotification.createForAdmins({
        type: notificationType,
        targetType,
        targetId,
        summary,
      });

      return id;
    })();

    return AuditLog.findById(record);
  }

  static findRecent(limit = 100) {
    return db.prepare(`
      SELECT a.id, a.actor_id, a.action, a.target_type, a.target_id, a.summary, a.created_at,
             u.name AS actor_name, u.email AS actor_email
      FROM audit_logs a
      LEFT JOIN users u ON u.id = a.actor_id
      ORDER BY a.created_at DESC
      LIMIT ?
    `).all(limit);
  }

  static findById(id) {
    return db.prepare('SELECT * FROM audit_logs WHERE id = ?').get(id);
  }
}

module.exports = AuditLog;
