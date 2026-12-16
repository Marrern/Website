const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');
const AuditLog = require('./AuditLog');

class ModerationAction {
  static createTable() {
    db.sync.prepare(`
      CREATE TABLE IF NOT EXISTS moderation_actions (
        id TEXT PRIMARY KEY,
        admin_id TEXT NOT NULL,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        reason TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (admin_id) REFERENCES users(id)
      )
    `).run();
    db.sync.prepare('CREATE INDEX IF NOT EXISTS idx_moderation_actions_target ON moderation_actions(target_type, target_id, created_at DESC)').run();
  }

  static create({ adminId, action, targetType, targetId, reason }) {
    const id = uuidv4();
    const result = db.sync.prepare(`
      INSERT INTO moderation_actions (id, admin_id, action, target_type, target_id, reason)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, adminId, action, targetType, targetId, reason || null);
    AuditLog.record({
      id,
      actorId: adminId,
      action,
      targetType,
      targetId,
      summary: reason || action,
    });
    return result;
  }
}

module.exports = ModerationAction;
