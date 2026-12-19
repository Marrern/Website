require('dotenv').config({ path: '/etc/secrets/.env' });
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const db = require('./config/database');
const migrateLegacyMedia = require('./services/migrateLegacyMedia');

const User = require('./models/User');
const Category = require('./models/Category');
const Listing = require('./models/Listing');
const Favorite = require('./models/Favorite');
const Message = require('./models/Message');
const Sale = require('./models/Sale');
const EmailVerification = require('./models/EmailVerification');
const PhoneVerificationRateLimit = require('./models/PhoneVerificationRateLimit');
const SavedSearch = require('./models/SavedSearch');
const ListingReport = require('./models/ListingReport');
const ModerationReport = require('./models/ModerationReport');
const ModerationAction = require('./models/ModerationAction');
const AdminNotification = require('./models/AdminNotification');
const UserNotification = require('./models/UserNotification');
const AuditLog = require('./models/AuditLog');

// Register async PostgreSQL implementations before routes start serving requests.
if (db.isPostgres) {
  require('./models/postgresCore')();
  require('./models/postgresSocial')();
  require('./models/postgresAccount')();
}

const authRoutes = require('./routes/auth');
const listingRoutes = require('./routes/listings');
const categoryRoutes = require('./routes/categories');
const messageRoutes = require('./routes/messages');
const userRoutes = require('./routes/users');
const adminRoutes = require('./routes/admin');
const jobsRoutes = require('./routes/jobs');
const contactRoutes = require('./routes/contact');
const processListingLifecycle = require('./services/listingLifecycle');

const app = express();
const PORT = process.env.PORT || 5000;
const PUBLIC_SITE_URL = (process.env.CLIENT_URL || 'https://suqmalta.com').replace(/\/+$/, '');
const clientBuildPath = path.join(__dirname, '../client/dist');
const clientIndexPath = path.join(clientBuildPath, 'index.html');

async function initializeMessagingTables() {
  await db.prepare(`CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    preferences TEXT NOT NULL DEFAULT '{}',
    updated_at ${db.isPostgres ? 'TIMESTAMPTZ' : 'DATETIME'} NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS account_deletion_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','cancelled','completed')),
    requested_at ${db.isPostgres ? 'TIMESTAMPTZ' : 'DATETIME'} NOT NULL DEFAULT CURRENT_TIMESTAMP,
    cancelled_at ${db.isPostgres ? 'TIMESTAMPTZ' : 'DATETIME'}
  )`).run();
  try {
    await db.prepare('ALTER TABLE messages ADD COLUMN attachment_url TEXT').run();
  } catch (error) {
    if (!/already exists|duplicate column/i.test(error.message || '')) throw error;
  }
  await db.prepare(`CREATE TABLE IF NOT EXISTS message_presence (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    last_seen BIGINT NOT NULL
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS message_typing (
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL,
    PRIMARY KEY (conversation_id, user_id)
  )`).run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_message_typing_expiry ON message_typing(expires_at)').run();
  const conversationTimestampType = db.isPostgres ? 'TIMESTAMPTZ' : 'DATETIME';
  await db.prepare(`CREATE TABLE IF NOT EXISTS hidden_conversations (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    conversation_type TEXT NOT NULL,
    conversation_id TEXT NOT NULL,
    hidden_at ${conversationTimestampType} DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, conversation_type, conversation_id)
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS admin_conversations (
    id TEXT PRIMARY KEY,
    admin_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at ${conversationTimestampType} DEFAULT CURRENT_TIMESTAMP,
    updated_at ${conversationTimestampType} DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (admin_id, user_id),
    CHECK (admin_id <> user_id)
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS admin_messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES admin_conversations(id) ON DELETE CASCADE,
    sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    receiver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at ${conversationTimestampType} DEFAULT CURRENT_TIMESTAMP
  )`).run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_admin_messages_conversation_created ON admin_messages(conversation_id, created_at)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_admin_messages_receiver_unread ON admin_messages(receiver_id, is_read)').run();
  const blockCreatedAtType = db.isPostgres ? 'TIMESTAMPTZ' : 'DATETIME';
  await db.prepare(`CREATE TABLE IF NOT EXISTS user_blocks (
    id TEXT PRIMARY KEY,
    blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at ${blockCreatedAtType} DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (blocker_id, blocked_id),
    CHECK (blocker_id <> blocked_id)
  )`).run();
  await db.prepare('CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx ON user_blocks(blocked_id)').run();
  const riskIdDefault = db.isPostgres ? 'gen_random_uuid()::text' : "(lower(hex(randomblob(16))))";
  const riskDetailsType = db.isPostgres ? 'JSONB' : 'TEXT';
  await db.prepare(`CREATE TABLE IF NOT EXISTS listing_risk_flags (
    id TEXT PRIMARY KEY DEFAULT ${riskIdDefault},
    listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    seller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    risk_type TEXT NOT NULL CHECK (risk_type IN ('duplicate', 'suspicious_content')),
    risk_score INTEGER NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100),
    details ${riskDetailsType} NOT NULL DEFAULT '${db.isPostgres ? '{}' : '{}'}',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'dismissed', 'actioned')),
    created_at ${db.isPostgres ? 'TIMESTAMPTZ' : 'DATETIME'} DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (listing_id, risk_type)
  )`).run();
  await db.prepare('CREATE INDEX IF NOT EXISTS listing_risk_flags_status_idx ON listing_risk_flags(status, created_at DESC)').run();
  if (db.isPostgres && String(process.env.DATABASE_PROVIDER || '').toLowerCase() === 'supabase') {
    const roles = await db.prepare(`SELECT COUNT(*) AS count FROM pg_roles
      WHERE rolname IN ('anon', 'authenticated', 'service_role')`).get();
    if (Number(roles?.count || 0) === 3) {
      for (const table of ['message_presence', 'message_typing', 'user_blocks', 'admin_conversations', 'admin_messages', 'user_settings', 'account_deletion_requests']) {
        await db.prepare(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`).run();
        await db.prepare(`REVOKE ALL ON ${table} FROM anon, authenticated`).run();
        await db.prepare(`GRANT ALL ON ${table} TO service_role`).run();
      }
    }
  }
}

async function ensurePetsCategory() {
  const parent = await db.prepare(`
    INSERT INTO categories (id, name, slug, icon, description, parent_id)
    VALUES ('pets-accessories', 'Pets & Accessories', 'pets-accessories', '🐾',
      'Pet supplies, accessories, and responsible rehoming', NULL)
    ON CONFLICT (slug) DO UPDATE SET
      name = EXCLUDED.name, icon = EXCLUDED.icon, description = EXCLUDED.description
    RETURNING id
  `).get();
  const subcategories = [
    ['pet-adoption-rehoming', 'Pet Adoption & Rehoming'],
    ['pet-food-treats', 'Pet Food & Treats'],
    ['pet-toys-accessories', 'Toys & Accessories'],
    ['collars-leads-harnesses', 'Collars, Leads & Harnesses'],
    ['pet-beds-furniture', 'Beds & Furniture'],
    ['pet-carriers-travel', 'Carriers & Travel'],
    ['pet-grooming-care', 'Grooming & Care'],
    ['aquariums-fish-supplies', 'Aquariums & Fish Supplies'],
    ['bird-small-animal-supplies', 'Bird & Small Animal Supplies'],
  ];
  for (const [slug, name] of subcategories) {
    await db.prepare(`
      INSERT INTO categories (id, name, slug, icon, description, parent_id)
      VALUES (?, ?, ?, '🐾', ?, ?)
      ON CONFLICT (slug) DO UPDATE SET
        name = EXCLUDED.name, icon = EXCLUDED.icon,
        description = EXCLUDED.description, parent_id = EXCLUDED.parent_id
    `).run(slug, name, slug, name + ' in Pets & Accessories', parent.id);
  }
}

async function ensureBabyKidsCategory() {
  const parent = await db.prepare(`
    INSERT INTO categories (id, name, slug, icon, description, parent_id)
    VALUES ('baby-kids', 'Baby & Kids', 'baby-kids', '🧸',
      'Baby and children’s clothing, equipment, toys, and nursery essentials', NULL)
    ON CONFLICT (slug) DO UPDATE SET
      name = EXCLUDED.name, icon = EXCLUDED.icon, description = EXCLUDED.description
    RETURNING id
  `).get();
  const subcategories = [
    ['baby-equipment', 'Baby Equipment'],
    ['prams-strollers', 'Prams & Strollers'],
    ['car-seats', 'Car Seats'],
    ['nursery-furniture', 'Nursery Furniture'],
    ['baby-toys-games', 'Baby Toys & Games'],
    ['feeding-accessories', 'Feeding & Accessories'],
    ['baby-safety', 'Baby Safety'],
    ['kids-clothing', 'Kids Clothing'],
  ];
  for (const [slug, name] of subcategories) {
    await db.prepare(`
      INSERT INTO categories (id, name, slug, icon, description, parent_id)
      VALUES (?, ?, ?, '🧸', ?, ?)
      ON CONFLICT (slug) DO UPDATE SET
        name = EXCLUDED.name, icon = EXCLUDED.icon,
        description = EXCLUDED.description, parent_id = EXCLUDED.parent_id
    `).run(slug, name, slug, name + ' in Baby & Kids', parent.id);
  }
}

async function backfillMissingListingCoordinates() {
  const listings = await db.prepare(`
    SELECT id, location
    FROM listings
    WHERE location_latitude IS NULL OR location_longitude IS NULL
  `).all();

  let updated = 0;
  for (const listing of listings) {
    const centroid = Listing.resolveLocalityCoordinates(listing.location);
    if (!centroid) continue;
    const result = await db.prepare(`
      UPDATE listings
      SET location_latitude = COALESCE(location_latitude, ?),
          location_longitude = COALESCE(location_longitude, ?)
      WHERE id = ?
        AND (location_latitude IS NULL OR location_longitude IS NULL)
    `).run(centroid.latitude, centroid.longitude, listing.id);
    updated += result.changes || 0;
  }

  if (updated > 0) {
    console.log(`[startup] restored locality coordinates for ${updated} legacy listings`);
  }
  return updated;
}

async function initializeDatabase() {
  console.log('[startup] initializing database', { engine: db.engine, provider: db.provider || 'sqlite' });
  if (db.isPostgres) {
    console.log('[startup] connecting to PostgreSQL');
    await db.ready();
    console.log('[startup] PostgreSQL connection ready');
    await db.prepare(`CREATE TABLE IF NOT EXISTS password_reset_tokens (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at BIGINT NOT NULL, created_at BIGINT NOT NULL)`).run();
    // The moderation audit review workflow is used by the audit-log API.
    // Create it during application startup as well as in the Supabase migration
    // so existing production databases cannot silently miss this table.
    await db.prepare(`CREATE TABLE IF NOT EXISTS audit_log_reviews (
      id TEXT PRIMARY KEY,
      audit_log_id TEXT NOT NULL UNIQUE REFERENCES audit_logs(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved')),
      assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
      notes TEXT,
      reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`).run();
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_audit_log_reviews_status ON audit_log_reviews(status)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_audit_log_reviews_updated ON audit_log_reviews(updated_at DESC)').run();
    const requiredTables = [
      'users','categories','listings','conversations','messages','favorites','offers','sales',
      'reviews','saved_searches','listing_reports','moderation_actions','admin_notifications',
      'user_notifications','audit_logs','audit_log_reviews','moderation_reports','email_verification_tokens','phone_verification_rate_limits','password_reset_tokens',
    ];
    console.log('[startup] checking required PostgreSQL tables');
    const rows = await db.prepare("SELECT table_name FROM information_schema.tables WHERE table_schema='public'").all();
    const present = new Set(rows.map((row) => row.table_name));
    const missing = requiredTables.filter((name) => !present.has(name));
    if (missing.length) {
      throw new Error('Supabase schema is incomplete. Missing tables: ' + missing.join(', ') + '. Apply the SUQ Supabase migration before starting the API.');
    }
    await backfillMissingListingCoordinates();
    await ensurePetsCategory();
    await ensureBabyKidsCategory();
    // Explicit Supabase migration for offer authorship. The generic model schema
    // collector is intentionally bypassed for Supabase, so this must run here.
    await db.prepare('ALTER TABLE offers ADD COLUMN IF NOT EXISTS created_by TEXT').run();
    await db.prepare('UPDATE offers SET created_by = buyer_id WHERE created_by IS NULL').run();
    console.log('[startup] offer authorship migration complete');

    // Keep the live Supabase sales table aligned with the sale cancellation workflow.
    // These columns may be absent on databases created before cancellation support.
    await db.prepare('ALTER TABLE sales ADD COLUMN IF NOT EXISTS cancelled_by TEXT REFERENCES users(id)').run();
    await db.prepare('ALTER TABLE sales ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ').run();
    await db.prepare('ALTER TABLE sales ADD COLUMN IF NOT EXISTS cancellation_reason TEXT').run();
    await db.prepare('ALTER TABLE sales ADD COLUMN IF NOT EXISTS cancellation_details TEXT').run();
    await db.prepare('ALTER TABLE listings ADD COLUMN IF NOT EXISTS sold_at TIMESTAMPTZ').run();
    await db.prepare("UPDATE listings SET sold_at = COALESCE(updated_at, created_at) WHERE status = 'sold' AND sold_at IS NULL").run();
    // Existing Supabase databases retain the original two-state CHECK constraint.
    // Replace it explicitly so the cancellation workflow can persist status='cancelled'.
    await db.prepare('ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_status_check').run();
    await db.prepare("ALTER TABLE sales ADD CONSTRAINT sales_status_check CHECK (status IN ('awaiting_confirmation', 'completed', 'cancelled'))").run();
    console.log('[startup] sale cancellation columns and status constraint migration complete');
    console.log('[startup] initializing messaging and moderation tables');
    await initializeMessagingTables();
    await migrateLegacyMedia();
    console.log('[startup] database initialization complete');
    return;
  }

  User.createTable();
  await db.prepare(`CREATE TABLE IF NOT EXISTS password_reset_tokens (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL)`).run();
  EmailVerification.createTable();
  PhoneVerificationRateLimit.createTable();
  Category.createTable();
  Listing.createTable();
  Favorite.createTable();
  Message.createTable();
  Sale.createTables();
  SavedSearch.createTable();
  ListingReport.createTable();
  await ModerationReport.createTable();
  ModerationAction.createTable();
  AdminNotification.createTable();
  UserNotification.createTable();
  AuditLog.createTable();
  Category.ensureDefaults();
  await db.ready();
  await initializeMessagingTables();
  console.log('[startup] SQLite database initialization complete');
}

// Security middleware and conservative in-process rate limits.
const createRateLimiter = ({ windowMs, max, message }) => {
  const buckets = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) { entry = { count: 0, resetAt: now + windowMs }; buckets.set(key, entry); }
    entry.count += 1;
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    res.setHeader('RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));
    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      return res.status(429).json({ message });
    }
    if (buckets.size > 10000) for (const [k,v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    next();
  };
};

const allowedOrigins = new Set([
  'https://suqmalta.com', 'https://www.suqmalta.com',
  ...(process.env.CLIENT_URL ? [process.env.CLIENT_URL.replace(/\/$/, '')] : []),
  ...(process.env.NODE_ENV !== 'production' ? ['http://localhost:5173', 'http://localhost:3000'] : []),
]);
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization'],
}));
app.use((req,res,next)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(self)');
  res.setHeader('Cross-Origin-Opener-Policy','same-origin-allow-popups');
  if(req.secure || req.headers['x-forwarded-proto']==='https') res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains');
  next();
});
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

const authGeneralLimiter=createRateLimiter({windowMs:15*60*1000,max:100,message:'Too many authentication requests. Please try again later.'});
const authSensitiveLimiter=createRateLimiter({windowMs:15*60*1000,max:10,message:'Too many attempts. Please wait before trying again.'});
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve uploaded files from the configured persistent directory when deployed.
const uploadsPath = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(__dirname, '../uploads');
fs.mkdirSync(uploadsPath, { recursive: true });
app.use('/uploads', express.static(uploadsPath));

// Routes
app.use('/api/auth', authGeneralLimiter);
app.use('/api/auth/login', authSensitiveLimiter);
app.use('/api/auth/register', authSensitiveLimiter);
app.use('/api/auth/forgot-password', authSensitiveLimiter);
app.use('/api/auth/reset-password', authSensitiveLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/listings', listingRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/users', userRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/jobs', jobsRoutes);
app.use('/api/contact', contactRoutes);

// Health check: verify the database is reachable, not just that Express is running.
app.get('/api/health', async (req, res) => {
  try {
    await db.prepare('SELECT 1 AS ok').get();
    res.json({ status: 'ok', message: 'Suq API is running', database: db.engine, provider: db.provider || 'sqlite' });
  } catch (error) {
    console.error('Health check database failure:', error.message);
    res.status(503).json({ status: 'error', message: 'Database unavailable' });
  }
});

// Public XML sitemap: include only canonical, public Malta marketplace pages.
app.get('/sitemap.xml', async (req, res, next) => {
  try {
    const [categories, listings] = await Promise.all([
      db.prepare(`
        SELECT c.slug, MAX(l.updated_at) AS last_modified
        FROM categories c
        JOIN listings l ON l.category_id = c.id
        JOIN users u ON u.id = l.seller_id
        WHERE l.status = 'active' AND COALESCE(u.is_suspended, 0) = 0
        GROUP BY c.slug
        ORDER BY c.slug
      `).all(),
      db.prepare(`
        SELECT l.id, l.updated_at
        FROM listings l
        JOIN users u ON u.id = l.seller_id
        WHERE l.status = 'active' AND COALESCE(u.is_suspended, 0) = 0
        ORDER BY l.updated_at DESC
        LIMIT 50000
      `).all(),
    ]);
    const urls = [
      { loc: `${PUBLIC_SITE_URL}/`, priority: '1.0' },
      { loc: `${PUBLIC_SITE_URL}/categories`, priority: '0.8' },
      { loc: `${PUBLIC_SITE_URL}/about`, priority: '0.5' },
      ...categories.map((category) => ({
        loc: `${PUBLIC_SITE_URL}/category/${encodeURIComponent(category.slug)}`,
        lastmod: category.last_modified,
        priority: '0.7',
      })),
      ...listings.map((listing) => ({
        loc: `${PUBLIC_SITE_URL}/listings/${encodeURIComponent(listing.id)}`,
        lastmod: listing.updated_at,
        priority: '0.6',
      })),
    ];
    const xmlEscape = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
    const body = urls.map((url) => `<url><loc>${xmlEscape(url.loc)}</loc>${url.lastmod ? `<lastmod>${new Date(url.lastmod).toISOString()}</lastmod>` : ''}<priority>${url.priority}</priority></url>`).join('');
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`);
  } catch (error) {
    console.error('Failed to generate sitemap:', error);
    next(error);
  }
});

app.use(express.static(clientBuildPath, {
  setHeaders: (res, filePath) => {
    // Always revalidate the SPA entry point so deployments do not leave browsers
    // running an older JavaScript bundle after a new release.
    if (path.basename(filePath) === 'index.html') {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
  },
}));

app.get('*', (req, res, next) => {
  if (req.path === '/api' || req.path.startsWith('/api/')) return next();
  if (fs.existsSync(clientIndexPath)) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.sendFile(clientIndexPath);
  }
  return next();
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ message: 'Internal server error' });
});

async function startServer() {
  console.log('[startup] beginning server initialization');
  await initializeDatabase();
  console.log('[startup] database ready; starting HTTP listener');
  const runListingLifecycle = async () => {
    try {
      await processListingLifecycle();
    } catch (error) {
      console.error('Failed to process listing lifecycle:', error);
    }
  };
  const server = app.listen(PORT, () => {
    console.log(`Suq server running on port ${PORT} using ${db.engine}`);
  });
  // Lifecycle maintenance must not hold up Render's startup/health check.
  setImmediate(runListingLifecycle);
  const listingLifecycleTimer = setInterval(runListingLifecycle, 60 * 60 * 1000);
  listingLifecycleTimer.unref();
  const shutdown = async () => {
    clearInterval(listingLifecycleTimer);
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  return server;
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error('Suq startup failed:', error);
    process.exitCode = 1;
  });
}

module.exports = app;
module.exports.initializeDatabase = initializeDatabase;
