const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');

const withTransaction = (work) => db.isPostgres
  ? db.transaction(work)
  : work({ prepare: db.prepare.bind(db) });

class ModerationReport {
  static async createTable() {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS moderation_reports (
        id TEXT PRIMARY KEY,
        report_type TEXT NOT NULL CHECK (report_type IN ('profile', 'message')),
        reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        target_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        message_id TEXT REFERENCES messages(id) ON DELETE CASCADE,
        listing_id TEXT REFERENCES listings(id) ON DELETE SET NULL,
        reason TEXT NOT NULL,
        details TEXT,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'dismissed', 'actioned')),
        moderator_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        moderator_note TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        CHECK (
          (report_type = 'profile' AND target_user_id IS NOT NULL AND message_id IS NULL)
          OR (report_type = 'message' AND message_id IS NOT NULL AND target_user_id IS NOT NULL)
        )
      )
    `).run();
    await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS moderation_reports_profile_unique ON moderation_reports(reporter_id, target_user_id) WHERE report_type = 'profile'").run();
    await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS moderation_reports_message_unique ON moderation_reports(reporter_id, message_id) WHERE report_type = 'message'").run();
    await db.prepare('CREATE INDEX IF NOT EXISTS moderation_reports_status_created ON moderation_reports(status, created_at DESC)').run();
  }

  static async create({ reportType, reporterId, targetUserId, messageId = null, listingId = null, reason, details }) {
    const id = uuidv4();
    await withTransaction(async (tx) => {
      await tx.prepare(`
        INSERT INTO moderation_reports
          (id, report_type, reporter_id, target_user_id, message_id, listing_id, reason, details)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, reportType, reporterId, targetUserId, messageId, listingId, reason, details || null);

      const summary = reportType === 'profile' ? 'A user profile was reported' : 'A chat message was reported';
      const admins = await tx.prepare('SELECT id FROM users WHERE is_admin = 1 AND COALESCE(is_suspended, 0) = 0').all();
      for (const admin of admins) {
        await tx.prepare(`
          INSERT INTO admin_notifications (id, user_id, type, target_type, target_id, summary)
          VALUES (?, ?, 'report', ?, ?, ?)
        `).run(uuidv4(), admin.id, reportType, id, summary);
      }
      await tx.prepare(`
        INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, summary, details)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(uuidv4(), reporterId, reportType + '.reported', reportType, id, summary, JSON.stringify({ reason, targetUserId, messageId, listingId }));
    });
    return this.findById(id);
  }

  static findById(id) {
    return db.prepare('SELECT * FROM moderation_reports WHERE id = ?').get(id);
  }

  static findAll(status = 'pending') {
    return db.prepare(`
      SELECT r.*,
        reporter.name AS reporter_name, reporter.email AS reporter_email,
        target.name AS target_user_name, target.email AS target_user_email,
        moderator.name AS moderator_name,
        m.content AS message_content,
        l.title AS listing_title
      FROM moderation_reports r
      JOIN users reporter ON reporter.id = r.reporter_id
      LEFT JOIN users target ON target.id = r.target_user_id
      LEFT JOIN users moderator ON moderator.id = r.moderator_id
      LEFT JOIN messages m ON m.id = r.message_id
      LEFT JOIN listings l ON l.id = r.listing_id
      WHERE r.status = ?
      ORDER BY r.created_at ASC
      LIMIT 200
    `).all(status);
  }

  static async resolve(id, moderatorId, action, note) {
    return withTransaction(async (tx) => {
      const report = await tx.prepare("SELECT * FROM moderation_reports WHERE id = ? AND status = 'pending'").get(id);
      if (!report) return null;

      let nextStatus = 'dismissed';
      let actionName = 'dismiss_report';
      if (action === 'suspend_user') {
        const target = await tx.prepare('SELECT id, is_admin, is_suspended FROM users WHERE id = ?').get(report.target_user_id);
        if (!target) throw Object.assign(new Error('The reported user no longer exists.'), { status: 409 });
        if (target.is_admin || target.id === moderatorId) {
          throw Object.assign(new Error('Administrator accounts cannot be suspended through a report.'), { status: 409 });
        }
        if (!target.is_suspended) {
          await tx.prepare('UPDATE users SET is_suspended = 1, suspension_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(note || 'Suspended after a moderation report.', target.id);
        }
        nextStatus = 'actioned';
        actionName = 'suspend_user';
      } else if (action !== 'dismiss') {
        throw Object.assign(new Error('Choose a valid moderation action.'), { status: 400 });
      }

      await tx.prepare(`
        UPDATE moderation_reports
        SET status = ?, moderator_id = ?, moderator_note = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'pending'
      `).run(nextStatus, moderatorId, note || null, id);

      await tx.prepare(`
        INSERT INTO moderation_actions (id, admin_id, action, target_type, target_id, reason)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(uuidv4(), moderatorId, actionName, report.report_type === 'profile' ? 'user' : 'message', report.report_type === 'profile' ? report.target_user_id : report.message_id, note || report.reason);

      await tx.prepare(`
        INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, summary, details)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(uuidv4(), moderatorId, actionName, report.report_type, id, note || actionName, JSON.stringify({ reportId: id, targetUserId: report.target_user_id, messageId: report.message_id }));

      return { id, status: nextStatus };
    });
  }
}

module.exports = ModerationReport;
