const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');

class AuditLog {
  static createTable() {
    db.sync.prepare(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT,
        action TEXT NOT NULL,
        target_type TEXT,
        target_id TEXT,
        summary TEXT NOT NULL,
        details TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
      )
    `).run();
    db.sync.prepare('CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC)').run();
    const columns = db.sync.prepare('PRAGMA table_info(audit_logs)').all();
    if (!columns.some((column) => column.name === 'details')) {
      db.sync.prepare('ALTER TABLE audit_logs ADD COLUMN details TEXT').run();
    }
    db.sync.prepare(`
      INSERT OR IGNORE INTO audit_logs (id, actor_id, action, target_type, target_id, summary, created_at)
      SELECT id, admin_id, action, target_type, target_id, COALESCE(reason, action), created_at
      FROM moderation_actions
    `).run();
  }

  static record({ id = uuidv4(), actorId, action, targetType, targetId, summary, details, notificationType = 'audit' }) {
    const record = db.sync.transaction(() => {
      db.sync.prepare(`
        INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, summary, details)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, actorId || null, action, targetType || null, targetId || null, summary, details ? JSON.stringify(details) : null);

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
    return db.sync.prepare(`
      SELECT a.id, a.actor_id, a.action, a.target_type, a.target_id, a.summary, a.details, a.created_at,
             u.name AS actor_name, u.email AS actor_email
      FROM audit_logs a
      LEFT JOIN users u ON u.id = a.actor_id
      ORDER BY a.created_at DESC
      LIMIT ?
    `).all(limit);
  }

  static findById(id) {
    return db.sync.prepare('SELECT * FROM audit_logs WHERE id = ?').get(id);
  }
}

module.exports = AuditLog;
