require('dotenv').config({ path: '/etc/secrets/.env' });
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const db = require('./config/database');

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
const processListingLifecycle = require('./services/listingLifecycle');

const app = express();
const PORT = process.env.PORT || 5000;
const clientBuildPath = path.join(__dirname, '../client/dist');
const clientIndexPath = path.join(clientBuildPath, 'index.html');

async function initializeDatabase() {
  if (db.isPostgres) {
    await db.ready();
    await db.prepare(`CREATE TABLE IF NOT EXISTS password_reset_tokens (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at BIGINT NOT NULL, created_at BIGINT NOT NULL)`).run();
    const requiredTables = [
      'users','categories','listings','conversations','messages','favorites','offers','sales',
      'reviews','saved_searches','listing_reports','moderation_actions','admin_notifications',
      'user_notifications','audit_logs','moderation_reports','email_verification_tokens','phone_verification_rate_limits','password_reset_tokens',
    ];
    const rows = await db.prepare("SELECT table_name FROM information_schema.tables WHERE table_schema='public'").all();
    const present = new Set(rows.map((row) => row.table_name));
    const missing = requiredTables.filter((name) => !present.has(name));
    if (missing.length) {
      throw new Error('Supabase schema is incomplete. Missing tables: ' + missing.join(', ') + '. Apply the SUQ Supabase migration before starting the API.');
    }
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
}

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve uploaded files from the configured persistent directory when deployed.
const uploadsPath = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(__dirname, '../uploads');
fs.mkdirSync(uploadsPath, { recursive: true });
app.use('/uploads', express.static(uploadsPath));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/listings', listingRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/users', userRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/jobs', jobsRoutes);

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

app.use(express.static(clientBuildPath));

app.get('*', (req, res, next) => {
  if (req.path === '/api' || req.path.startsWith('/api/')) return next();
  if (fs.existsSync(clientIndexPath)) return res.sendFile(clientIndexPath);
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
  await initializeDatabase();
  const runListingLifecycle = async () => {
    try {
      await processListingLifecycle();
    } catch (error) {
      console.error('Failed to process listing lifecycle:', error);
    }
  };
  await runListingLifecycle();
  const listingLifecycleTimer = setInterval(runListingLifecycle, 60 * 60 * 1000);
  listingLifecycleTimer.unref();
  const server = app.listen(PORT, () => {
    console.log(`Suq server running on port ${PORT} using ${db.engine}`);
  });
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
