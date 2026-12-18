const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');

class Message {
  static createTable() {
    db.sync.prepare(`
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        listing_id TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        receiver_id TEXT NOT NULL,
        content TEXT NOT NULL,
        attachment_url TEXT,
        is_read INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (listing_id) REFERENCES listings(id),
        FOREIGN KEY (sender_id) REFERENCES users(id),
        FOREIGN KEY (receiver_id) REFERENCES users(id)
      )
    `).run();
    db.sync.prepare('CREATE INDEX IF NOT EXISTS idx_messages_listing_participants_created ON messages (listing_id, sender_id, receiver_id, created_at)').run();
    db.sync.prepare(`
      CREATE TABLE IF NOT EXISTS hidden_conversations (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        conversation_type TEXT NOT NULL,
        conversation_id TEXT NOT NULL,
        hidden_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, conversation_type, conversation_id)
      )
    `).run();
    db.sync.prepare(`
      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        listing_id TEXT NOT NULL,
        buyer_id TEXT NOT NULL,
        seller_id TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (listing_id, buyer_id, seller_id),
        FOREIGN KEY (listing_id) REFERENCES listings(id),
        FOREIGN KEY (buyer_id) REFERENCES users(id),
        FOREIGN KEY (seller_id) REFERENCES users(id)
      )
    `).run();
    db.sync.prepare(`
      CREATE TABLE IF NOT EXISTS user_blocks (
        id TEXT PRIMARY KEY,
        blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (blocker_id, blocked_id),
        CHECK (blocker_id <> blocked_id)
      )
    `).run();
    db.sync.prepare('CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx ON user_blocks(blocked_id)').run();
    db.sync.prepare(`
      INSERT OR IGNORE INTO conversations (id, listing_id, buyer_id, seller_id, created_at)
      SELECT MIN(m.id), m.listing_id,
             CASE WHEN m.sender_id = l.seller_id THEN m.receiver_id ELSE m.sender_id END,
             l.seller_id, MIN(m.created_at)
      FROM messages m
      JOIN listings l ON l.id = m.listing_id
      WHERE m.sender_id != m.receiver_id
      GROUP BY m.listing_id,
               CASE WHEN m.sender_id = l.seller_id THEN m.receiver_id ELSE m.sender_id END,
               l.seller_id
    `).run();
  }

  static createConversation(listingId, buyerId, sellerId) {
    const id = uuidv4();
    db.sync.prepare(`
      INSERT INTO conversations (id, listing_id, buyer_id, seller_id)
      VALUES (?, ?, ?, ?)
      ON CONFLICT (listing_id, buyer_id, seller_id) DO NOTHING
    `).run(id, listingId, buyerId, sellerId);
    return this.findConversationByListing(listingId, buyerId, sellerId);
  }

  static findConversationByListing(listingId, buyerId, sellerId) {
    return db.sync.prepare(`
      SELECT c.id, c.listing_id, c.buyer_id, c.seller_id, c.created_at,
             l.title as listing_title, l.images as listing_images,
             buyer.name as buyer_name, seller.name as seller_name,
             buyer.avatar as buyer_avatar, seller.avatar as seller_avatar
      FROM conversations c
      JOIN listings l ON l.id = c.listing_id
      JOIN users buyer ON buyer.id = c.buyer_id
      JOIN users seller ON seller.id = c.seller_id
      WHERE c.listing_id = ? AND c.buyer_id = ? AND c.seller_id = ?
    `).get(listingId, buyerId, sellerId);
  }

  static create(messageData) {
    const { id, listing_id, sender_id, receiver_id, content, attachment_url = null } = messageData;
    const stmt = db.prepare(`
      INSERT INTO messages (id, listing_id, sender_id, receiver_id, content, attachment_url, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    // Persist millisecond-precision UTC timestamps so messages can be ordered
    // correctly against offers and purchase events created between messages.
    stmt.run(id, listing_id, sender_id, receiver_id, content, attachment_url, new Date().toISOString());
    return this.findById(id);
  }

  static findById(id) {
    return db.sync.prepare(`
      SELECT m.*, u.name as sender_name
      FROM messages m
      JOIN users u ON m.sender_id = u.id
      WHERE m.id = ?
    `).get(id);
  }

  static findConversation(listingId, userId1, userId2, { page = 1, limit = 50 } = {}) {
    // Fetch the newest page first, then display that page chronologically.
    // This avoids making active chats load from the beginning of long histories.
    return db.sync.prepare(`
      SELECT page_messages.*, sender.name as sender_name
      FROM (
        SELECT *
        FROM messages
        WHERE listing_id = ? AND (
          (sender_id = ? AND receiver_id = ?) OR
          (sender_id = ? AND receiver_id = ?)
        )
        ORDER BY created_at DESC, id DESC
        LIMIT ? OFFSET ?
      ) page_messages
      JOIN users sender ON page_messages.sender_id = sender.id
      ORDER BY page_messages.created_at ASC, page_messages.id ASC
    `).all(listingId, userId1, userId2, userId2, userId1, parseInt(limit), (parseInt(page) - 1) * parseInt(limit));
  }

  static findMessagesAfter(listingId, userId1, userId2, afterMessageId, limit = 100) {
    return db.sync.prepare(`
      SELECT m.*, u.name as sender_name
      FROM messages m
      JOIN users u ON m.sender_id = u.id
      WHERE m.listing_id = ?
        AND (
          (m.sender_id = ? AND m.receiver_id = ?) OR
          (m.sender_id = ? AND m.receiver_id = ?)
        )
        AND m.created_at >= (
          SELECT cursor.created_at FROM messages cursor
          WHERE cursor.id = ? AND cursor.listing_id = ?
        )
        AND m.id <> ?
      ORDER BY m.created_at ASC, m.id ASC
      LIMIT ?
    `).all(
      listingId, userId1, userId2, userId2, userId1,
      afterMessageId, listingId, afterMessageId, limit
    );
  }

  static findConversationsByUser(userId) {
    return db.sync.prepare(`
      SELECT c.id, c.listing_id, c.buyer_id, c.seller_id,
             l.title as listing_title, l.images as listing_images,
             CASE WHEN c.buyer_id = ? THEN c.seller_id ELSE c.buyer_id END as other_user_id,
             CASE WHEN c.buyer_id = ? THEN seller.name ELSE buyer.name END as other_user_name,
             CASE WHEN c.buyer_id = ? THEN seller.avatar ELSE buyer.avatar END as other_user_avatar,
             COALESCE(latest.created_at, c.created_at) as created_at,
             latest.content as last_message,
             (SELECT COUNT(*) FROM messages unread WHERE unread.listing_id = c.listing_id
               AND unread.sender_id = CASE WHEN c.buyer_id = ? THEN c.seller_id ELSE c.buyer_id END
               AND unread.receiver_id = ? AND unread.is_read = 0) as unread_count,
             presence.last_seen as other_user_last_seen
      FROM conversations c
      JOIN listings l ON l.id = c.listing_id
      JOIN users buyer ON buyer.id = c.buyer_id
      JOIN users seller ON seller.id = c.seller_id
      LEFT JOIN message_presence presence ON presence.user_id = CASE WHEN c.buyer_id = ? THEN c.seller_id ELSE c.buyer_id END
      LEFT JOIN messages latest ON latest.id = (
        SELECT m.id FROM messages m
        WHERE m.listing_id = c.listing_id
          AND ((m.sender_id = c.buyer_id AND m.receiver_id = c.seller_id)
            OR (m.sender_id = c.seller_id AND m.receiver_id = c.buyer_id))
        ORDER BY m.created_at DESC, m.rowid DESC
        LIMIT 1
      )
      WHERE (c.buyer_id = ? OR c.seller_id = ?)
        AND NOT EXISTS (
          SELECT 1 FROM hidden_conversations hidden
          WHERE hidden.user_id = ? AND hidden.conversation_type = 'listing'
            AND hidden.conversation_id = c.listing_id || ':' || CASE WHEN c.buyer_id = ? THEN c.seller_id ELSE c.buyer_id END
            AND COALESCE(latest.created_at, c.created_at) <= hidden.hidden_at
        )
      ORDER BY COALESCE(latest.created_at, c.created_at) DESC
    `).all(userId, userId, userId, userId, userId, userId, userId, userId, userId, userId);
  }

  static async markAsRead(messageId, userId) {
    await db.sync.prepare('UPDATE messages SET is_read = 1 WHERE id = ? AND receiver_id = ?').run(messageId, userId);
    return db.sync.prepare('UPDATE admin_messages SET is_read = 1 WHERE id = ? AND receiver_id = ?').run(messageId, userId);
  }

  static async unreadCount(userId) {
    const normal = await db.sync.prepare('SELECT COUNT(*) AS count FROM messages WHERE receiver_id = ? AND is_read = 0').get(userId);
    const admin = await db.sync.prepare('SELECT COUNT(*) AS count FROM admin_messages WHERE receiver_id = ? AND is_read = 0').get(userId);
    return Number(normal?.count || 0) + Number(admin?.count || 0);
  }
}

module.exports = Message;