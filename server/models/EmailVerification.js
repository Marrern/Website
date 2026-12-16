const crypto = require('crypto');
const db = require('../config/database');

class EmailVerification {
  static createTable() {
    db.prepare(`
      CREATE TABLE IF NOT EXISTS email_verification_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `).run();
  }

  static async createForUser(userId) {
    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const now = Math.floor(Date.now() / 1000);

    await db.transaction(async (tx) => {
      await tx.prepare('DELETE FROM email_verification_tokens WHERE user_id = ?').run(userId);
      await tx.prepare(`
      INSERT INTO email_verification_tokens (token_hash, user_id, expires_at, created_at)
      VALUES (?, ?, ?, ?)
      `).run(tokenHash, userId, now + 60 * 60, now);
    });

    return token;
  }

  static async verify(token) {
    return Boolean(await EmailVerification.verifyAndGetUserId(token));
  }

  static async verifyAndGetUserId(token) {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const now = Math.floor(Date.now() / 1000);
    return db.transaction(async (tx) => {
      const record = await tx.prepare(`
        SELECT user_id FROM email_verification_tokens
        WHERE token_hash = ? AND expires_at > ?
      `).get(tokenHash, now);
      if (!record) return null;

      await tx.prepare('UPDATE users SET email_verified = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
        .run(record.user_id);
      await tx.prepare('DELETE FROM email_verification_tokens WHERE user_id = ?').run(record.user_id);
      return record.user_id;
    });
  }
}

module.exports = EmailVerification;
