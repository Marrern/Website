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
    db.sync.prepare("CREATE TABLE IF NOT EXISTS audit_log_reviews (id TEXT PRIMARY KEY, audit_log_id TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved')), assigned_to TEXT, notes TEXT, reviewed_by TEXT, reviewed_at DATETIME, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (audit_log_id) REFERENCES audit_logs(id) ON DELETE CASCADE, FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL, FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL)").run();
    db.sync.prepare('CREATE INDEX IF NOT EXISTS idx_audit_log_reviews_status ON audit_log_reviews(status)').run();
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
             u.name AS actor_name, u.email AS actor_email,
             COALESCE(r.status, 'open') AS review_status, r.notes AS review_notes,
             r.assigned_to, assigned.name AS assigned_to_name,
             r.reviewed_by, reviewer.name AS reviewed_by_name, r.reviewed_at
      FROM audit_logs a
      LEFT JOIN users u ON u.id = a.actor_id
      LEFT JOIN audit_log_reviews r ON r.audit_log_id = a.id
      LEFT JOIN users assigned ON assigned.id = r.assigned_to
      LEFT JOIN users reviewer ON reviewer.id = r.reviewed_by
      ORDER BY a.created_at DESC
      LIMIT ?
    `).all(limit);
  }

  static saveReview({ auditLogId, status, notes, reviewerId }) {
    const existing = db.sync.prepare('SELECT id FROM audit_log_reviews WHERE audit_log_id = ?').get(auditLogId);
    if (!existing) {
      db.sync.prepare("INSERT INTO audit_log_reviews (id, audit_log_id, status, assigned_to, notes, reviewed_by, reviewed_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, CASE WHEN ? = 'resolved' THEN CURRENT_TIMESTAMP ELSE NULL END, CURRENT_TIMESTAMP)").run(uuidv4(), auditLogId, status, status === 'open' ? null : reviewerId, notes || null, status === 'resolved' ? reviewerId : null, status);
    } else {
      db.sync.prepare("UPDATE audit_log_reviews SET status = ?, assigned_to = CASE WHEN ? = 'open' THEN NULL ELSE ? END, notes = ?, reviewed_by = CASE WHEN ? = 'resolved' THEN ? ELSE reviewed_by END, reviewed_at = CASE WHEN ? = 'resolved' THEN CURRENT_TIMESTAMP WHEN ? = 'open' THEN NULL ELSE reviewed_at END, updated_at = CURRENT_TIMESTAMP WHERE audit_log_id = ?").run(status, status, reviewerId, notes || null, status, reviewerId, status, status, auditLogId);
    }
    return db.sync.prepare('SELECT r.status AS review_status, r.notes AS review_notes, r.assigned_to, assigned.name AS assigned_to_name, r.reviewed_by, reviewer.name AS reviewed_by_name, r.reviewed_at FROM audit_log_reviews r LEFT JOIN users assigned ON assigned.id = r.assigned_to LEFT JOIN users reviewer ON reviewer.id = r.reviewed_by WHERE r.audit_log_id = ?').get(auditLogId);
  }
  static findById(id) {
    return db.sync.prepare('SELECT * FROM audit_logs WHERE id = ?').get(id);
  }
}

module.exports = AuditLog;
