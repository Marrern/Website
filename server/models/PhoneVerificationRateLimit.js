const db = require('../config/database');

const COOLDOWN_SECONDS = 60;

class PhoneVerificationRateLimit {
  static createTable() {
    db.prepare(`
      CREATE TABLE IF NOT EXISTS phone_verification_rate_limits (
        user_id TEXT PRIMARY KEY,
        sent_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `).run();
  }

  static async secondsUntilNextRequest(userId) {
    const record = await db.prepare('SELECT sent_at FROM phone_verification_rate_limits WHERE user_id = ?')
      .get(userId);
    if (!record) return 0;
    return Math.max(0, record.sent_at + COOLDOWN_SECONDS - Math.floor(Date.now() / 1000));
  }

  static async recordSent(userId) {
    await db.prepare(`
      INSERT INTO phone_verification_rate_limits (user_id, sent_at)
      VALUES (?, ?)
      ON CONFLICT(user_id) DO UPDATE SET sent_at = excluded.sent_at
    `).run(userId, Math.floor(Date.now() / 1000));
  }
}

module.exports = PhoneVerificationRateLimit;
