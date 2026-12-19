const express = require('express');
const router = express.Router();
require('../middleware/wrapAsyncRoutes')(router);
const User = require('../models/User');
const db = require('../config/database');
const ModerationReport = require('../models/ModerationReport');
const Favorite = require('../models/Favorite');
const Listing = require('../models/Listing');
const Sale = require('../models/Sale');
const SavedSearch = require('../models/SavedSearch');
const UserNotification = require('../models/UserNotification');
const { authMiddleware } = require('../middleware/auth');
const auditLogMiddleware = require('../middleware/auditLog');

const {
  PhoneVerificationError,
  normalizePhone,
  sendVerificationCode,
  verifyPhoneCode,
} = require('../services/smsVerification');

function phoneVerificationErrorResponse(error, res) {
  if (!(error instanceof PhoneVerificationError)) throw error;
  const status = {
    SMS_NOT_CONFIGURED: 503,
    SMS_UNAVAILABLE: 503,
    SMS_RATE_LIMITED: 429,
    SMS_REJECTED: 400,
  }[error.code] || 503;
  return res.status(status).json({
    message: status === 429
      ? 'Too many verification attempts. Please try again later.'
      : status === 400
        ? 'The phone number or verification code was rejected.'
        : 'Phone verification is temporarily unavailable.',
  });
}

router.post('/phone-verification/start', authMiddleware, auditLogMiddleware, async (req, res) => {
  const phone = normalizePhone(req.body?.phone);
  if (!phone) return res.status(400).json({ message: 'Enter a valid phone number in international format.' });

  const previous = await db.prepare('SELECT sent_at FROM phone_verification_rate_limits WHERE user_id = ?').get(req.user.id);
  const retryAfter = previous
    ? Math.max(0, Number(previous.sent_at) + 60 - Math.floor(Date.now() / 1000))
    : 0;
  if (retryAfter > 0) {
    return res.status(429).json({ message: 'Please wait before requesting another code.', retryAfter });
  }

  try {
    await sendVerificationCode(phone);
    await db.prepare(`
      INSERT INTO phone_verification_rate_limits (user_id, sent_at)
      VALUES (?, ?)
      ON CONFLICT(user_id) DO UPDATE SET sent_at = excluded.sent_at
    `).run(req.user.id, Math.floor(Date.now() / 1000));
    await db.prepare(`
      UPDATE users
      SET phone = ?, is_verified = CASE WHEN COALESCE(phone, '') = ? THEN is_verified ELSE 0 END,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(phone, phone, req.user.id);
    return res.json({ message: 'Verification code sent.', phone });
  } catch (error) {
    if (error instanceof PhoneVerificationError) return phoneVerificationErrorResponse(error, res);
    throw error;
  }
});

router.post('/phone-verification/confirm', authMiddleware, auditLogMiddleware, async (req, res) => {
  const phone = normalizePhone(req.body?.phone);
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!phone || !/^\d{4,8}$/.test(code)) {
    return res.status(400).json({ message: 'Enter a valid phone number and verification code.' });
  }

  try {
    const approved = await verifyPhoneCode(phone, code);
    if (!approved) return res.status(400).json({ message: 'The verification code is invalid or expired.' });
    await db.prepare('UPDATE users SET phone = ?, is_verified = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .run(phone, req.user.id);
    const user = await User.findByIdAsync(req.user.id);
    return res.json({ message: 'Phone number verified.', user });
  } catch (error) {
    if (error instanceof PhoneVerificationError) return phoneVerificationErrorResponse(error, res);
    throw error;
  }
});

function normalizeSavedSearchFilters(input) {
  const allowedFields = new Set([
    'q', 'category', 'subcategory', 'location', 'island', 'radius',
    'latitude', 'longitude', 'minPrice', 'maxPrice', 'sort',
  ]);
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Search filters must be an object.' };
  }

  const filters = {};
  for (const [field, rawValue] of Object.entries(input)) {
    if (!allowedFields.has(field) || !['string', 'number'].includes(typeof rawValue)) {
      return { error: 'The saved search contains an unsupported filter.' };
    }
    const value = String(rawValue).trim();
    if (!value) continue;
    if (value.length > 200) return { error: 'Search filters must be 200 characters or fewer.' };
    filters[field] = value;
  }

  if (filters.island && !['malta', 'gozo'].includes(filters.island.toLowerCase())) {
    return { error: 'Choose Malta or Gozo for the island filter.' };
  }
  if (filters.sort && !['newest', 'popular', 'price_asc', 'price_desc'].includes(filters.sort)) {
    return { error: 'Choose a valid sort order.' };
  }

  for (const field of ['minPrice', 'maxPrice', 'radius', 'latitude', 'longitude']) {
    if (filters[field] === undefined) continue;
    const value = Number(filters[field]);
    const limits = {
      minPrice: [0, Number.MAX_SAFE_INTEGER],
      maxPrice: [0, Number.MAX_SAFE_INTEGER],
      radius: [1, 200],
      latitude: [-90, 90],
      longitude: [-180, 180],
    }[field];
    if (!Number.isFinite(value) || value < limits[0] || value > limits[1]) {
      return { error: `The saved ${field} filter is invalid.` };
    }
    filters[field] = String(value);
  }
  if (filters.minPrice && filters.maxPrice && Number(filters.minPrice) > Number(filters.maxPrice)) {
    return { error: 'Minimum price cannot exceed maximum price.' };
  }
  if (Boolean(filters.latitude) !== Boolean(filters.longitude)) {
    return { error: 'Choose a location with valid map coordinates.' };
  }
  if (filters.radius && !filters.latitude && !filters.location) {
    return { error: 'Add a locality or map location before saving a distance filter.' };
  }
  if (filters.radius && filters.location && !filters.latitude
    && !Listing.resolveLocalityCoordinates(filters.location)) {
    return { error: 'Choose a map suggestion for this locality before saving distance filters.' };
  }
  if (filters.island) filters.island = filters.island.toLowerCase();
  return { filters };
}

router.get('/favorites', authMiddleware, async (req, res) => {
  try {
    res.json({ favorites: await Favorite.findByUser(req.user.id) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

router.post('/favorites/:listingId', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const listing = await Listing.findById(req.params.listingId);
    if (!listing) return res.status(404).json({ message: 'Listing not found' });
    if (listing.status !== 'active' || listing.seller_suspended) {
      return res.status(409).json({ message: 'Only active listings can be saved' });
    }

    const result = await Favorite.add(req.user.id, listing.id);
    return res.status(result.changes ? 201 : 200).json({ favorite: true });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.delete('/favorites/:listingId', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    await Favorite.remove(req.user.id, req.params.listingId);
    return res.json({ favorite: false });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.get('/saved-searches', authMiddleware, async (req, res) => {
  try {
    return res.json({ savedSearches: await SavedSearch.findByUser(req.user.id) });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.post('/saved-searches', authMiddleware, auditLogMiddleware, async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ message: 'Saved search data must be an object.' });
  }
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (name.length < 2 || name.length > 60) {
    return res.status(400).json({ message: 'Saved search names must be between 2 and 60 characters.' });
  }
  const normalized = normalizeSavedSearchFilters(req.body.filters);
  if (normalized.error) return res.status(400).json({ message: normalized.error });

  try {
    const savedSearch = await SavedSearch.create(req.user.id, name, normalized.filters);
    return res.status(201).json({ savedSearch });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' || error.code === '23505') {
      return res.status(409).json({ code: 'SAVED_SEARCH_NAME_EXISTS', message: 'You already have a saved search with this name.' });
    }
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.delete('/saved-searches/:id', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const result = await SavedSearch.remove(req.params.id, req.user.id);
    return result.changes
      ? res.json({ removed: true })
      : res.status(404).json({ message: 'Saved search not found.' });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});


const DEFAULT_NOTIFICATION_PREFERENCES = {
  messages: true, listingUpdates: true, savedSearches: true, promotions: false,
  emailMessages: true, emailListingUpdates: true, emailSavedSearches: true, emailPromotions: false,
};
router.get('/deletion-status', authMiddleware, async (req, res) => {
  const row = await db.prepare("SELECT status FROM account_deletion_requests WHERE user_id = ?").get(req.user.id);
  return res.json({ pending: row?.status === 'pending', status: row?.status || null });
});
router.get('/settings', authMiddleware, async (req, res) => {
  const row = await db.prepare('SELECT preferences FROM user_settings WHERE user_id = ?').get(req.user.id);
  let preferences = {};
  try { preferences = row?.preferences ? JSON.parse(row.preferences) : {}; } catch {}
  return res.json({ notifications: { ...DEFAULT_NOTIFICATION_PREFERENCES, ...(preferences.notifications || {}) } });
});
router.put('/settings', authMiddleware, auditLogMiddleware, async (req, res) => {
  const input = req.body?.notifications;
  if (!input || typeof input !== 'object' || Array.isArray(input)) return res.status(400).json({ message: 'Notification preferences are required.' });
  const notifications = {};
  for (const key of Object.keys(DEFAULT_NOTIFICATION_PREFERENCES)) {
    if (typeof input[key] !== 'boolean') return res.status(400).json({ message: 'Invalid notification preference.' });
    notifications[key] = input[key];
  }
  await db.prepare(`INSERT INTO user_settings (user_id, preferences, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id) DO UPDATE SET preferences = excluded.preferences, updated_at = CURRENT_TIMESTAMP`)
    .run(req.user.id, JSON.stringify({ notifications }));
  return res.json({ notifications });
});
router.get('/data-export', authMiddleware, async (req, res) => {
  const id = req.user.id;
  const [account, listings, favorites, savedSearches, notifications, blockedUsers, sentMessages, receivedMessages, sales, purchases] = await Promise.all([
    db.prepare('SELECT id,name,email,phone,location,bio,avatar,banner,phone_visible,email_visible,location_visible,created_at,updated_at FROM users WHERE id=?').get(id),
    db.prepare('SELECT id,title,description,price,category_id,location,status,created_at,updated_at FROM listings WHERE seller_id=?').all(id),
    db.prepare('SELECT listing_id,created_at FROM favorites WHERE user_id=?').all(id),
    db.prepare('SELECT id,name,filters,created_at FROM saved_searches WHERE user_id=?').all(id),
    db.prepare('SELECT id,type,actor_id,target_type,target_id,data,read_at,created_at FROM user_notifications WHERE user_id=?').all(id),
    db.prepare('SELECT blocked_id,created_at FROM user_blocks WHERE blocker_id=?').all(id),
    db.prepare('SELECT id,listing_id,sender_id,receiver_id,content,created_at FROM messages WHERE sender_id=?').all(id),
    db.prepare('SELECT id,listing_id,sender_id,receiver_id,content,created_at FROM messages WHERE receiver_id=?').all(id),
    db.prepare('SELECT id,offer_id,buyer_id,status,created_at,completed_at FROM sales WHERE seller_id=?').all(id),
    db.prepare('SELECT id,offer_id,seller_id,status,created_at,completed_at FROM sales WHERE buyer_id=?').all(id),
  ]);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="suq-personal-data.json"');
  return res.json({ exportedAt: new Date().toISOString(), account, listings, favorites, savedSearches, notifications, blockedUsers, messages: { sent: sentMessages, received: receivedMessages }, sales, purchases });
});
router.post('/account/deletion-request', authMiddleware, auditLogMiddleware, async (req, res) => {
  if (req.body?.confirmation !== 'DELETE') return res.status(400).json({ message: 'Type DELETE to confirm your account deletion request.' });
  await db.prepare(`INSERT INTO account_deletion_requests (id, user_id, status, requested_at) VALUES (?, ?, 'pending', CURRENT_TIMESTAMP)
    ON CONFLICT(user_id) DO UPDATE SET status='pending', requested_at=CURRENT_TIMESTAMP, cancelled_at=NULL`)
    .run(require('uuid').v4(), req.user.id);
  return res.json({ message: 'Your deletion request has been submitted. SUQ support will contact you before any permanent deletion.' });
});
router.delete('/account/deletion-request', authMiddleware, async (req, res) => {
  await db.prepare("UPDATE account_deletion_requests SET status='cancelled', cancelled_at=CURRENT_TIMESTAMP WHERE user_id=? AND status='pending'").run(req.user.id);
  return res.json({ cancelled: true });
});

router.get('/notifications', authMiddleware, async (req, res) => {
  const limit = req.query.limit === undefined ? 30 : Number(req.query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    return res.status(400).json({ message: 'Choose a notification limit between 1 and 100.' });
  }
  try {
    return res.json(await UserNotification.findForUser(req.user.id, limit));
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.patch('/notifications/read-all', authMiddleware, async (req, res) => {
  try {
    await UserNotification.markAllRead(req.user.id);
    return res.json(await UserNotification.findForUser(req.user.id));
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.patch('/notifications/:id/read', authMiddleware, async (req, res) => {
  try {
    const notification = await UserNotification.markRead(req.params.id, req.user.id);
    if (!notification) return res.status(404).json({ message: 'Notification not found.' });
    return res.json({ notification });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

// Get user's sales and purchases stats
router.get('/:id/sales-stats', authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (req.user.id !== req.params.id && !req.user.is_admin && !req.user.is_owner) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    const [salesStats, purchasesStats] = await Promise.all([
      User.getSalesStats(req.params.id),
      User.getPurchasesStats(req.params.id),
    ]);
    res.json({ ...salesStats, ...purchasesStats });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get user profile by ID

router.post('/:id/report', authMiddleware, async (req, res) => {
  const allowedReasons = ['scam', 'harassment', 'spam', 'fake_profile', 'inappropriate', 'other'];
  const { reason, details } = req.body || {};
  if (!allowedReasons.includes(reason)) {
    return res.status(400).json({ message: 'Choose a valid reason for this report.' });
  }
  if (details !== undefined && (typeof details !== 'string' || details.trim().length > 1000)) {
    return res.status(400).json({ message: 'Report details must be 1,000 characters or fewer.' });
  }
  if (req.params.id === req.user.id) {
    return res.status(403).json({ message: 'You cannot report your own profile.' });
  }
  const target = await User.findById(req.params.id);
  if (!target || target.is_suspended) {
    return res.status(404).json({ message: 'This profile is not available to report.' });
  }
  try {
    const report = await ModerationReport.create({
      reportType: 'profile',
      reporterId: req.user.id,
      targetUserId: target.id,
      reason,
      details: typeof details === 'string' ? details.trim() : '',
    });
    return res.status(201).json({ report: { id: report.id, status: report.status } });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' || error.code === '23505') {
      return res.status(409).json({ code: 'REPORT_ALREADY_EXISTS', message: 'You have already reported this profile.' });
    }
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

async function getSellerResponseMetrics(sellerId) {
  // Use the seller's 10 most recently active buyer conversations. If there are
  // fewer than 10 conversations, the query naturally uses all available chats.
  const conversations = await db.prepare(`
    SELECT recent.first_buyer_message, recent.first_seller_response
    FROM (
      SELECT
        (
          SELECT MIN(buyer_message.created_at)
          FROM messages buyer_message
          WHERE buyer_message.listing_id = c.listing_id
            AND buyer_message.sender_id = c.buyer_id
            AND buyer_message.receiver_id = c.seller_id
        ) AS first_buyer_message,
        (
          SELECT MIN(seller_message.created_at)
          FROM messages seller_message
          WHERE seller_message.listing_id = c.listing_id
            AND seller_message.sender_id = c.seller_id
            AND seller_message.receiver_id = c.buyer_id
            AND seller_message.created_at >= (
              SELECT MIN(buyer_message.created_at)
              FROM messages buyer_message
              WHERE buyer_message.listing_id = c.listing_id
                AND buyer_message.sender_id = c.buyer_id
                AND buyer_message.receiver_id = c.seller_id
            )
        ) AS first_seller_response,
        (
          SELECT MAX(chat_message.created_at)
          FROM messages chat_message
          WHERE chat_message.listing_id = c.listing_id
            AND (
              (chat_message.sender_id = c.buyer_id AND chat_message.receiver_id = c.seller_id)
              OR (chat_message.sender_id = c.seller_id AND chat_message.receiver_id = c.buyer_id)
            )
        ) AS last_activity
      FROM conversations c
      WHERE c.seller_id = ?
    ) recent
    WHERE recent.first_buyer_message IS NOT NULL
    ORDER BY recent.last_activity DESC
    LIMIT 10
  `).all(sellerId);

  // Only chats with a seller reply have a measurable response duration.
  const responseDurations = conversations
    .filter((conversation) => conversation.first_seller_response)
    .map((conversation) => (
      new Date(conversation.first_seller_response).getTime()
      - new Date(conversation.first_buyer_message).getTime()
    ) / 1000)
    .filter((seconds) => Number.isFinite(seconds) && seconds >= 0);

  const average_response_seconds = responseDurations.length
    ? responseDurations.reduce((total, seconds) => total + seconds, 0) / responseDurations.length
    : null;

  // Keep the existing broad speed field for any other clients using it.
  const response_speed = average_response_seconds === null
    ? null
    : average_response_seconds <= 60 * 60
      ? 'fast'
      : average_response_seconds <= 240 * 60
        ? 'average'
        : 'slow';

  return { response_speed, average_response_seconds };
}

router.get('/:id', async (req, res) => {
  try {
    const user = await db.prepare(`
      SELECT id, name, location, location_visible, avatar, banner, bio,
             phone, phone_visible, email, email_visible, email_verified, trusted_seller,
             created_at, is_suspended
      FROM users
      WHERE id = ?
    `).get(req.params.id);
    if (!user || user.is_suspended) {
      return res.status(404).json({ message: 'User not found' });
    }
    const [ratingSummary, sellerStats, responseMetrics] = await Promise.all([
      Sale.getReviewsForUser(user.id),
      db.prepare(`
        SELECT COUNT(*) AS completed_sales
        FROM sales
        WHERE seller_id = ? AND status = 'completed'
      `).get(user.id),
      getSellerResponseMetrics(user.id),
    ]);
    const accountAgeDays = Math.floor((Date.now() - new Date(user.created_at).getTime()) / 86400000);
    const automaticallyTrusted = !user.is_suspended
      && Number(sellerStats.completed_sales || 0) >= 5
      && Number(ratingSummary.count || 0) >= 5
      && Number(ratingSummary.average || 0) >= 4.8
      && accountAgeDays >= 30;
    res.json({
      user: {
        id: user.id,
        name: user.name,
        location: user.location_visible ? user.location : null,
        avatar: user.avatar,
        banner: user.banner,
        bio: user.bio,
        phone: user.phone_visible ? user.phone : null,
        email: user.email_visible ? user.email : null,
        email_verified: user.email_verified === true || Number(user.email_verified) === 1,
        trusted_seller: automaticallyTrusted || (user.trusted_seller === true || Number(user.trusted_seller) === 1),
        created_at: user.created_at,
        rating: ratingSummary.average,
        review_count: ratingSummary.count,
        response_speed: responseMetrics.response_speed,
        average_response_seconds: responseMetrics.average_response_seconds,
        completed_sales: Number(sellerStats.completed_sales || 0),
      },
      reviews: ratingSummary.reviews,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update user profile
router.put('/profile', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const updates = {};
    if (req.body.name) updates.name = req.body.name;
    if (typeof req.body.phone === 'string') updates.phone = req.body.phone.trim();
    if (req.body.location) updates.location = req.body.location;
    if (req.body.bio) updates.bio = req.body.bio;
    if (req.body.avatar) updates.avatar = req.body.avatar;
    if (typeof req.body.phone_visible === 'boolean') updates.phone_visible = req.body.phone_visible ? 1 : 0;
    if (typeof req.body.email_visible === 'boolean') updates.email_visible = req.body.email_visible ? 1 : 0;
    if (typeof req.body.location_visible === 'boolean') updates.location_visible = req.body.location_visible ? 1 : 0;

    const user = await User.update(req.user.id, updates);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({ message: 'Profile updated successfully', user });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Upload profile picture
router.post('/profile/avatar', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const { avatar } = req.body;
    if (!avatar || typeof avatar !== 'string') {
      return res.status(400).json({ message: 'Avatar URL is required' });
    }
    if (avatar.length > 1000000) {
      return res.status(400).json({ message: 'Avatar data too large' });
    }
    const user = await User.update(req.user.id, { avatar });
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ message: 'Profile picture updated', user });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Upload banner picture
router.post('/profile/banner', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const { banner } = req.body;
    if (!banner || typeof banner !== 'string') {
      return res.status(400).json({ message: 'Banner URL is required' });
    }
    if (banner.length > 1000000) {
      return res.status(400).json({ message: 'Banner data too large' });
    }
    const user = await User.update(req.user.id, { banner });
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ message: 'Banner updated', user });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get user's listings
router.get('/:id/listings', async (req, res) => {
  try {
    const { page, limit } = req.query;
    const seller = await db.prepare('SELECT id, is_suspended FROM users WHERE id = ?').get(req.params.id);
    if (!seller || seller.is_suspended) return res.json({ listings: [] });
    const listings = await Listing.findBySeller(req.params.id, { page, limit, publicView: true });
    res.json({ listings });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});


router.get('/:id/blocked', authMiddleware, async (req, res) => {
  if (req.params.id !== req.user.id) return res.status(403).json({ message: 'Not authorized.' });
  const rows = await db.prepare(`
    SELECT u.id, u.name, u.avatar, u.location, u.location_visible, ub.created_at AS blocked_at
    FROM user_blocks ub
    INNER JOIN users u ON u.id = ub.blocked_id
    WHERE ub.blocker_id = ?
    ORDER BY ub.created_at DESC
  `).all(req.user.id);
  const blockedUsers = rows.map((row) => ({
    id: row.id,
    name: row.name,
    avatar: row.avatar,
    location: row.location_visible ? row.location : null,
    blocked_at: row.blocked_at,
  }));
  res.json({ blockedUserIds: blockedUsers.map((row) => row.id), blockedUsers });
});

router.post('/:id/block', authMiddleware, auditLogMiddleware, async (req, res) => {
  if (req.params.id === req.user.id) return res.status(400).json({ message: 'You cannot block yourself.' });
  const target = await User.findByIdAsync(req.params.id);
  if (!target) return res.status(404).json({ message: 'User not found.' });
  await db.prepare('INSERT INTO user_blocks (id, blocker_id, blocked_id) VALUES (?, ?, ?) ON CONFLICT (blocker_id, blocked_id) DO NOTHING').run(require('uuid').v4(), req.user.id, req.params.id);
  res.json({ blocked: true, userId: req.params.id });
});

router.delete('/:id/block', authMiddleware, auditLogMiddleware, async (req, res) => {
  await db.prepare('DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?').run(req.user.id, req.params.id);
  res.json({ blocked: false, userId: req.params.id });
});

module.exports = router;