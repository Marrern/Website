// Creates the PostgreSQL schema matching the live SQLite database.
// Safe to re-run: every statement is idempotent.
const { Pool } = require('pg');
const env = require('../scripts/env');

if (!env.DATABASE_URL) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const pool = new Pool({ connectionString: env.DATABASE_URL });

const statements = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    phone TEXT,
    location TEXT DEFAULT 'Malta',
    avatar TEXT,
    bio TEXT,
    is_verified INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    phone_visible INTEGER DEFAULT 0,
    email_visible INTEGER DEFAULT 0,
    location_visible INTEGER DEFAULT 1,
    email_verified INTEGER NOT NULL DEFAULT 1,
    is_admin INTEGER NOT NULL DEFAULT 0,
    is_suspended INTEGER NOT NULL DEFAULT 0,
    suspension_reason TEXT,
    is_owner INTEGER NOT NULL DEFAULT 0,
    auth_provider TEXT NOT NULL DEFAULT 'local',
    google_id TEXT,
    banner TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id) WHERE google_id IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email))`,

  `CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    icon TEXT,
    description TEXT,
    parent_id TEXT REFERENCES categories(id),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_categories_parent_id ON categories(parent_id)`,

  `CREATE TABLE IF NOT EXISTS listings (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    price DOUBLE PRECISION,
    category_id TEXT REFERENCES categories(id),
    condition TEXT DEFAULT 'used',
    location TEXT DEFAULT 'Malta',
    images TEXT,
    status TEXT DEFAULT 'active',
    seller_id TEXT NOT NULL REFERENCES users(id),
    views INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    vehicle_details TEXT,
    attributes TEXT,
    location_latitude DOUBLE PRECISION,
    location_longitude DOUBLE PRECISION,
    expires_at TIMESTAMPTZ,
    expiration_notice_sent_at TIMESTAMPTZ,
    expired_at TIMESTAMPTZ,
    original_price DOUBLE PRECISION
  )`,
  `CREATE INDEX IF NOT EXISTS idx_listings_category_status_created ON listings(category_id, status, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_listings_status_expires_at ON listings(status, expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_listings_seller_created ON listings(seller_id, created_at DESC)`,

  `CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    listing_id TEXT NOT NULL REFERENCES listings(id),
    buyer_id TEXT NOT NULL REFERENCES users(id),
    seller_id TEXT NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (listing_id, buyer_id, seller_id)
  )`,

  `CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    listing_id TEXT NOT NULL REFERENCES listings(id),
    sender_id TEXT NOT NULL REFERENCES users(id),
    receiver_id TEXT NOT NULL REFERENCES users(id),
    content TEXT NOT NULL,
    attachment_url TEXT,
    is_read INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_messages_listing_created ON messages(listing_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_receiver_unread ON messages(receiver_id, is_read)`,

  `CREATE TABLE IF NOT EXISTS message_presence (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    last_seen BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS message_typing (
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL,
    PRIMARY KEY (conversation_id, user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_message_typing_expiry ON message_typing(expires_at)`,

  `CREATE TABLE IF NOT EXISTS favorites (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, listing_id)
  )`,

  `CREATE TABLE IF NOT EXISTS offers (
    id TEXT PRIMARY KEY,
    listing_id TEXT NOT NULL REFERENCES listings(id),
    buyer_id TEXT NOT NULL REFERENCES users(id),
    seller_id TEXT NOT NULL REFERENCES users(id),
    amount DOUBLE PRECISION NOT NULL CHECK (amount > 0),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    created_by TEXT
  )`,
  `ALTER TABLE offers ADD COLUMN IF NOT EXISTS created_by TEXT`,
  `UPDATE offers SET created_by = buyer_id WHERE created_by IS NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_offers_one_pending_per_conversation
     ON offers (listing_id, buyer_id, seller_id) WHERE status = 'pending'`,

  `CREATE TABLE IF NOT EXISTS sales (
    id TEXT PRIMARY KEY,
    offer_id TEXT NOT NULL UNIQUE REFERENCES offers(id),
    listing_id TEXT NOT NULL REFERENCES listings(id),
    buyer_id TEXT NOT NULL REFERENCES users(id),
    seller_id TEXT NOT NULL REFERENCES users(id),
    status TEXT NOT NULL DEFAULT 'awaiting_confirmation'
      CHECK (status IN ('awaiting_confirmation', 'completed', 'cancelled')),
    buyer_confirmed_at TIMESTAMPTZ,
    seller_confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMPTZ,
    cancelled_by TEXT REFERENCES users(id),
    cancelled_at TIMESTAMPTZ,
    cancellation_reason TEXT,
    cancellation_details TEXT
  )`,
  `ALTER TABLE sales ADD COLUMN IF NOT EXISTS cancelled_by TEXT REFERENCES users(id)`,
  `ALTER TABLE sales ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ`,
  `ALTER TABLE sales ADD COLUMN IF NOT EXISTS cancellation_reason TEXT`,
  `ALTER TABLE sales ADD COLUMN IF NOT EXISTS cancellation_details TEXT`,
  `ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_status_check`,
  `ALTER TABLE sales ADD CONSTRAINT sales_status_check CHECK (status IN ('awaiting_confirmation', 'completed', 'cancelled'))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_one_open_sale_per_listing
     ON sales (listing_id) WHERE status = 'awaiting_confirmation'`,

  `CREATE TABLE IF NOT EXISTS reviews (
    id TEXT PRIMARY KEY,
    sale_id TEXT NOT NULL REFERENCES sales(id),
    reviewer_id TEXT NOT NULL REFERENCES users(id),
    reviewee_id TEXT NOT NULL REFERENCES users(id),
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (sale_id, reviewer_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_reviews_reviewee_created ON reviews (reviewee_id, created_at DESC)`,

  `CREATE TABLE IF NOT EXISTS saved_searches (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    filters TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, name)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_saved_searches_user ON saved_searches(user_id, created_at DESC)`,

  `CREATE TABLE IF NOT EXISTS listing_reports (
    id TEXT PRIMARY KEY,
    listing_id TEXT NOT NULL,
    reporter_id TEXT NOT NULL REFERENCES users(id),
    reason TEXT NOT NULL,
    details TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    moderator_id TEXT,
    moderator_note TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (listing_id, reporter_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_listing_reports_status_created ON listing_reports(status, created_at)`,


  `CREATE TABLE IF NOT EXISTS moderation_reports (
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
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (
      (report_type = 'profile' AND target_user_id IS NOT NULL AND message_id IS NULL)
      OR (report_type = 'message' AND message_id IS NOT NULL AND target_user_id IS NOT NULL)
    )
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS moderation_reports_profile_unique
    ON moderation_reports(reporter_id, target_user_id) WHERE report_type = 'profile'`,
  `CREATE UNIQUE INDEX IF NOT EXISTS moderation_reports_message_unique
    ON moderation_reports(reporter_id, message_id) WHERE report_type = 'message'`,
  `CREATE INDEX IF NOT EXISTS moderation_reports_status_created
    ON moderation_reports(status, created_at DESC)`,

  `CREATE TABLE IF NOT EXISTS moderation_actions (
    id TEXT PRIMARY KEY,
    admin_id TEXT NOT NULL REFERENCES users(id),
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    reason TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_moderation_actions_target ON moderation_actions(target_type, target_id, created_at DESC)`,

  `CREATE TABLE IF NOT EXISTS admin_notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    summary TEXT NOT NULL,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_admin_notifications_user_read_created
     ON admin_notifications(user_id, read_at, created_at DESC)`,

  `CREATE TABLE IF NOT EXISTS user_notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    target_type TEXT,
    target_id TEXT,
    data TEXT NOT NULL DEFAULT '{}',
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_user_notifications_user_created ON user_notifications(user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_user_notifications_user_unread ON user_notifications(user_id, read_at)`,

  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    summary TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    details TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS audit_log_reviews (
    id TEXT PRIMARY KEY,
    audit_log_id TEXT NOT NULL UNIQUE REFERENCES audit_logs(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved')),
    assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
    notes TEXT,
    reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_log_reviews_status ON audit_log_reviews(status)`,

  `CREATE TABLE IF NOT EXISTS email_verification_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL,
    created_at BIGINT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS phone_verification_rate_limits (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    sent_at BIGINT NOT NULL
  )`,
];

(async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET CONSTRAINTS ALL DEFERRED');
    for (const sql of statements) {
      await client.query(sql);
    }
    await client.query('COMMIT');
    const tables = await client.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"
    );
    console.log('Schema ready. Tables:', tables.rows.map((r) => r.table_name).join(', '));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Schema creation failed:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
