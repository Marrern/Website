const express = require('express');
const router = express.Router();
require('../middleware/wrapAsyncRoutes')(router);
const User = require('../models/User');
const ModerationReport = require('../models/ModerationReport');
const Favorite = require('../models/Favorite');
const Listing = require('../models/Listing');
const Sale = require('../models/Sale');
const SavedSearch = require('../models/SavedSearch');
const UserNotification = require('../models/UserNotification');
const { authMiddleware } = require('../middleware/auth');
const auditLogMiddleware = require('../middleware/auditLog');
const PhoneVerificationRateLimit = require('../models/PhoneVerificationRateLimit');
const {
  PhoneVerificationError,
  normalizePhone,
  sendVerificationCode,
  verifyPhoneCode,
} = require('../services/smsVerification');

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

function sendPhoneVerificationError(res, error, action) {
  if (!(error instanceof PhoneVerificationError)) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }

  if (error.code === 'SMS_NOT_CONFIGURED') {
    return res.status(503).json({
      message: 'Phone verification is not configured yet. Please contact the site administrator.',
    });
  }
  if (error.code === 'SMS_RATE_LIMITED') {
    return res.status(429).json({ message: 'Too many verification requests. Please try again later.' });
  }
  if (error.code === 'SMS_REJECTED') {
    return res.status(400).json({
      code: action === 'verify' ? 'INVALID_VERIFICATION_CODE' : 'PHONE_NUMBER_REJECTED',
      message: action === 'verify'
        ? 'This verification code is invalid or has expired.'
        : 'A code could not be sent to that number. Check the number and try again.',
    });
  }

  return res.status(503).json({
    message: 'Phone verification is temporarily unavailable. Please try again later.',
  });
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

router.get('/:id', async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user || user.is_suspended) {
      return res.status(404).json({ message: 'User not found' });
    }
    const ratingSummary = await Sale.getReviewsForUser(user.id);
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
        is_verified: user.is_verified,
        created_at: user.created_at,
        rating: ratingSummary.average,
        review_count: ratingSummary.count,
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

router.post('/phone-verification/start', authMiddleware, async (req, res) => {
  const phone = normalizePhone(req.body.phone);
  if (!phone) {
    return res.status(400).json({ message: 'Enter a phone number in international format, such as +356 7900 1234.' });
  }

  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ message: 'User not found' });
  if (user.is_verified && normalizePhone(user.phone) === phone) {
    return res.status(409).json({ code: 'PHONE_ALREADY_VERIFIED', message: 'This phone number is already verified.' });
  }

  const retryAfterSeconds = await PhoneVerificationRateLimit.secondsUntilNextRequest(req.user.id);
  if (retryAfterSeconds > 0) {
    return res.status(429).json({
      code: 'PHONE_VERIFICATION_COOLDOWN',
      retryAfterSeconds,
      message: 'Please wait before requesting another verification code.',
    });
  }

  try {
    await sendVerificationCode(phone);
    await PhoneVerificationRateLimit.recordSent(req.user.id);
    return res.json({ message: 'Verification code sent', phone });
  } catch (error) {
    return sendPhoneVerificationError(res, error, 'send');
  }
});

router.post('/phone-verification/confirm', authMiddleware, auditLogMiddleware, async (req, res) => {
  const phone = normalizePhone(req.body.phone);
  const { code } = req.body;
  if (!phone || typeof code !== 'string' || !/^\d{4,10}$/.test(code.trim())) {
    return res.status(400).json({ message: 'Enter the phone number and verification code.' });
  }

  try {
    const verified = await verifyPhoneCode(phone, code.trim());
    if (!verified) {
      return res.status(400).json({
        code: 'INVALID_VERIFICATION_CODE',
        message: 'This verification code is invalid or has expired.',
      });
    }

    const user = await User.setVerifiedPhone(req.user.id, phone);
    if (!user) return res.status(404).json({ message: 'User not found' });
    return res.json({ message: 'Phone number verified', user });
  } catch (error) {
    return sendPhoneVerificationError(res, error, 'verify');
  }
});

// Get user's listings
router.get('/:id/listings', async (req, res) => {
  try {
    const { page, limit } = req.query;
    const seller = await User.findById(req.params.id);
    if (!seller || seller.is_suspended) return res.json({ listings: [] });
    const listings = await Listing.findBySeller(req.params.id, { page, limit, publicView: true });
    res.json({ listings });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;