const db = require('../config/database');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');

class User {
  static configuredAdminEmails() {
    return new Set(String(process.env.ADMIN_EMAILS || '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean));
  }

  static configuredOwnerEmails() {
    return new Set(String(process.env.OWNER_EMAILS || '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean));
  }

  static normalizePhone(phone) {
    return typeof phone === 'string' ? phone.replace(/[^\d+]/g, '') : '';
  }

  static createTable() {
    const stmt = db.prepare(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        phone TEXT,
        location TEXT DEFAULT 'Malta',
        avatar TEXT,
        banner TEXT,
        bio TEXT,
        phone_visible INTEGER DEFAULT 0,
        email_visible INTEGER DEFAULT 0,
        location_visible INTEGER DEFAULT 1,
        is_verified INTEGER DEFAULT 0,
        trusted_seller INTEGER NOT NULL DEFAULT 0,
        email_verified INTEGER NOT NULL DEFAULT 1,
        is_admin INTEGER NOT NULL DEFAULT 0,
        is_owner INTEGER NOT NULL DEFAULT 0,
        is_suspended INTEGER NOT NULL DEFAULT 0,
        suspension_reason TEXT,
        auth_provider TEXT NOT NULL DEFAULT 'local',
        google_id TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    stmt.run();
    const columns = db.sync.prepare('PRAGMA table_info(users)').all();
    if (!columns.some((column) => column.name === 'phone_visible')) {
      db.sync.prepare('ALTER TABLE users ADD COLUMN phone_visible INTEGER DEFAULT 0').run();
    }
    if (!columns.some((column) => column.name === 'email_visible')) {
      db.sync.prepare('ALTER TABLE users ADD COLUMN email_visible INTEGER DEFAULT 0').run();
    }
    if (!columns.some((column) => column.name === 'location_visible')) {
      db.sync.prepare('ALTER TABLE users ADD COLUMN location_visible INTEGER DEFAULT 1').run();
    }
    if (!columns.some((column) => column.name === 'trusted_seller')) {
      db.sync.prepare('ALTER TABLE users ADD COLUMN trusted_seller INTEGER NOT NULL DEFAULT 0').run();
    }
    if (!columns.some((column) => column.name === 'email_verified')) {
      db.sync.prepare('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1').run();
    }
    if (!columns.some((column) => column.name === 'is_admin')) {
      db.sync.prepare('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0').run();
    }
    if (!columns.some((column) => column.name === 'is_owner')) {
      db.sync.prepare('ALTER TABLE users ADD COLUMN is_owner INTEGER NOT NULL DEFAULT 0').run();
    }
    if (!columns.some((column) => column.name === 'is_suspended')) {
      db.sync.prepare('ALTER TABLE users ADD COLUMN is_suspended INTEGER NOT NULL DEFAULT 0').run();
    }
    if (!columns.some((column) => column.name === 'suspension_reason')) {
      db.sync.prepare('ALTER TABLE users ADD COLUMN suspension_reason TEXT').run();
    }
    if (!columns.some((column) => column.name === 'auth_provider')) {
      db.sync.prepare("ALTER TABLE users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'local'").run();
    }
    if (!columns.some((column) => column.name === 'google_id')) {
      db.sync.prepare('ALTER TABLE users ADD COLUMN google_id TEXT').run();
    }
    if (!columns.some((column) => column.name === 'banner')) {
      db.sync.prepare('ALTER TABLE users ADD COLUMN banner TEXT').run();
    }
    db.sync.prepare('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id) WHERE google_id IS NOT NULL').run();

    if (process.env.OWNER_EMAILS !== undefined) {
      const ownerEmails = [...this.configuredOwnerEmails()];
      if (ownerEmails.length > 0) {
        db.sync.prepare(`UPDATE users SET is_owner = CASE WHEN LOWER(email) IN (${ownerEmails.map(() => '?').join(', ')}) THEN 1 ELSE 0 END`)
          .run(...ownerEmails);
      } else {
        db.sync.prepare('UPDATE users SET is_owner = 0').run();
      }
    }

    if (process.env.ADMIN_EMAILS !== undefined) {
      const adminEmails = [...this.configuredAdminEmails()];
      if (adminEmails.length > 0) {
        db.sync.prepare(`UPDATE users SET is_admin = CASE WHEN is_owner = 1 OR LOWER(email) IN (${adminEmails.map(() => '?').join(', ')}) THEN 1 ELSE 0 END`)
          .run(...adminEmails);
      } else {
        db.sync.prepare('UPDATE users SET is_admin = is_owner').run();
      }
    } else {
      db.sync.prepare('UPDATE users SET is_admin = 1 WHERE is_owner = 1').run();
    }
  }

  static findByEmail(email) {
    return db.sync.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email);
  }

  static async findByEmailAsync(email) {
    return db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email);
  }

  static async findByIdAsync(id) {
    return db.prepare(`
      SELECT id, name, email, phone, location, avatar, banner, bio,
             phone_visible, email_visible, location_visible, is_verified,
             trusted_seller, email_verified, is_admin, is_owner, is_suspended,
             suspension_reason, auth_provider, created_at
      FROM users
      WHERE id = ?
    `).get(id);
  }

  static findByGoogleId(googleId) {
    return db.sync.prepare('SELECT * FROM users WHERE google_id = ?').get(googleId);
  }

  static findById(id) {
    return db.sync.prepare('SELECT id, name, email, phone, location, avatar, banner, bio, phone_visible, email_visible, location_visible, is_verified, trusted_seller, email_verified, is_admin, is_owner, is_suspended, suspension_reason, auth_provider, created_at FROM users WHERE id = ?').get(id);
  }

  static getSalesStats(userId) {
    const sales = db.sync.prepare(`
      SELECT COUNT(*) as count, SUM(o.amount) as total_revenue
      FROM sales s
      JOIN offers o ON o.id = s.offer_id
      WHERE s.seller_id = ? AND s.status = 'completed'
    `).get(userId);
    return {
      total_sales: sales.count || 0,
      total_revenue: sales.total_revenue || 0,
    };
  }

  static getPurchasesStats(userId) {
    const purchases = db.sync.prepare(`
      SELECT COUNT(*) as count, SUM(o.amount) as total_spent
      FROM sales s
      JOIN offers o ON o.id = s.offer_id
      WHERE s.buyer_id = ? AND s.status = 'completed'
    `).get(userId);
    return {
      total_purchases: purchases.count || 0,
      total_spent: purchases.total_spent || 0,
    };
  }

  static findOrCreateGoogleUser({ googleId, email, name, avatar }) {
    const normalizedEmail = String(email).trim().toLowerCase();
    const displayName = String(name || normalizedEmail.split('@')[0] || 'Suq User').trim() || 'Suq User';
    const existing = this.findByGoogleId(googleId) || this.findByEmail(normalizedEmail);

    if (existing) {
      if (existing.google_id && existing.google_id !== googleId) {
        return { error: 'GOOGLE_ACCOUNT_MISMATCH' };
      }
      if (!existing.email_verified) {
        // Invalidate any unverified local password so a pre-registered account cannot be claimed without owning the inbox.
        const replacementHash = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 10);
        db.sync.prepare(`
          UPDATE users
          SET password = ?, auth_provider = 'google', google_id = ?, email_verified = 1,
              avatar = COALESCE(NULLIF(avatar, ''), ?), updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(replacementHash, googleId, avatar || null, existing.id);
        db.sync.prepare('DELETE FROM email_verification_tokens WHERE user_id = ?').run(existing.id);
      } else {
        db.sync.prepare(`
          UPDATE users
          SET google_id = COALESCE(google_id, ?),
              avatar = COALESCE(NULLIF(avatar, ''), ?),
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(googleId, avatar || null, existing.id);
      }
      return { user: this.findById(existing.id), created: false };
    }

    const id = uuidv4();
    const randomPassword = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 10);
    const isOwner = this.configuredOwnerEmails().has(normalizedEmail) ? 1 : 0;
    const isAdmin = isOwner || this.configuredAdminEmails().has(normalizedEmail) ? 1 : 0;
    db.sync.prepare(`
      INSERT INTO users (id, name, email, password, phone, location, avatar, email_verified, is_admin, is_owner, auth_provider, google_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'google', ?)
    `).run(id, displayName, normalizedEmail, randomPassword, '', 'Malta', avatar || null, isAdmin, isOwner, googleId);
    return { user: this.findById(id), created: true };
  }

  static create(userData) {
    const { id, name, email, password, phone, location, email_verified = 1 } = userData;
    const hashedPassword = bcrypt.hashSync(password, 10);
    const normalizedEmail = String(email).trim().toLowerCase();
    const isOwner = this.configuredOwnerEmails().has(normalizedEmail) ? 1 : 0;
    const isAdmin = isOwner || this.configuredAdminEmails().has(normalizedEmail) ? 1 : 0;
    const stmt = db.prepare(`
      INSERT INTO users (id, name, email, password, phone, location, email_verified, is_admin, is_owner)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(id, name, normalizedEmail, hashedPassword, phone, location, email_verified ? 1 : 0, isAdmin, isOwner);
    return this.findById(id);
  }

  static async findForModeration(search = '') {
    const query = typeof search === 'string' ? search.trim() : '';
    return db.prepare(`
      SELECT id, name, email, is_admin, is_owner, is_suspended, suspension_reason, trusted_seller, created_at
      FROM users
      WHERE (? = '' OR name LIKE ? OR email LIKE ?)
      ORDER BY is_suspended DESC, created_at DESC
      LIMIT 100
    `).all(query, `%${query}%`, `%${query}%`);
  }

  static setSuspended(id, suspended, reason = null) {
    const result = db.sync.prepare(`
      UPDATE users
      SET is_suspended = ?, suspension_reason = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND is_admin = 0
    `).run(suspended ? 1 : 0, suspended ? reason : null, id);
    return result.changes ? this.findById(id) : null;
  }

  static setAdmin(id, isAdmin) {
    const result = db.sync.prepare(`
      UPDATE users
      SET is_admin = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND is_owner = 0
    `).run(isAdmin ? 1 : 0, id);
    return result.changes ? this.findById(id) : null;
  }

  static update(id, updates) {
    const fields = [];
    const values = [];
    const allowedFields = new Set([
      'name',
      'phone',
      'location',
      'avatar',
      'banner',
      'bio',
      'phone_visible',
      'email_visible',
      'location_visible',
    ]);
    const currentUser = Object.prototype.hasOwnProperty.call(updates, 'phone')
      ? db.sync.prepare('SELECT phone FROM users WHERE id = ?').get(id)
      : null;
    const phoneChanged = currentUser
      && User.normalizePhone(currentUser.phone) !== User.normalizePhone(updates.phone);

    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.has(key)) {
        fields.push(`${key} = ?`);
        values.push(value);
      }
    }
    if (fields.length === 0) return null;
    if (phoneChanged) fields.push('is_verified = 0');
    values.push(id);
    const stmt = db.prepare(`UPDATE users SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`);
    stmt.run(...values);
    return this.findById(id);
  }

  static markPhoneVerified(id, phone) {
    db.sync.prepare('UPDATE users SET phone = ?, is_verified = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(phone, id);
    return this.findById(id);
  }

  static verifyPassword(plainPassword, hashedPassword) {
    return bcrypt.compareSync(plainPassword, hashedPassword);
  }
}

module.exports = User;