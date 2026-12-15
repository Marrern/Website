require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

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
const ModerationAction = require('./models/ModerationAction');
const AdminNotification = require('./models/AdminNotification');
const UserNotification = require('./models/UserNotification');
const AuditLog = require('./models/AuditLog');
const authRoutes = require('./routes/auth');
const listingRoutes = require('./routes/listings');
const categoryRoutes = require('./routes/categories');
const messageRoutes = require('./routes/messages');
const userRoutes = require('./routes/users');
const adminRoutes = require('./routes/admin');
const auditLogMiddleware = require('./middleware/auditLog');
const processListingLifecycle = require('./services/listingLifecycle');

const app = express();
const PORT = process.env.PORT || 5000;
const clientBuildPath = path.join(__dirname, '../client/dist');
const clientIndexPath = path.join(clientBuildPath, 'index.html');

User.createTable();
EmailVerification.createTable();
PhoneVerificationRateLimit.createTable();
Category.createTable();
Listing.createTable();
Favorite.createTable();
Message.createTable();
Sale.createTables();
SavedSearch.createTable();
ListingReport.createTable();
ModerationAction.createTable();
AdminNotification.createTable();
UserNotification.createTable();
AuditLog.createTable();
Category.ensureDefaults();

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(auditLogMiddleware);

// Serve static uploads
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/listings', listingRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/users', userRoutes);
app.use('/api/admin', adminRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Suq API is running' });
});

app.use(express.static(clientBuildPath));

app.get('*', (req, res, next) => {
  if (req.path === '/api' || req.path.startsWith('/api/')) {
    return next();
  }
  if (fs.existsSync(clientIndexPath)) {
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

if (require.main === module) {
  const runListingLifecycle = () => {
    try {
      processListingLifecycle();
    } catch (error) {
      console.error('Failed to process listing lifecycle:', error);
    }
  };
  runListingLifecycle();
  const listingLifecycleTimer = setInterval(runListingLifecycle, 60 * 60 * 1000);
  listingLifecycleTimer.unref();
  app.listen(PORT, () => {
    console.log(`Suq server running on port ${PORT}`);
  });
}

module.exports = app;