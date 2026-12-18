const express = require('express');
const db = require('../config/database');
const runTransaction = require('../services/runTransaction');
const User = require('../models/User');
const Listing = require('../models/Listing');
const ListingReport = require('../models/ListingReport');
const ModerationReport = require('../models/ModerationReport');
const ModerationAction = require('../models/ModerationAction');
const AuditLog = require('../models/AuditLog');
const AdminNotification = require('../models/AdminNotification');
const { authMiddleware, adminMiddleware, ownerMiddleware } = require('../middleware/auth');
const auditLogMiddleware = require('../middleware/auditLog');

const router = express.Router();
require('../middleware/wrapAsyncRoutes')(router);
const adminOnly = [authMiddleware, adminMiddleware, auditLogMiddleware];
const ownerOnly = [authMiddleware, adminMiddleware, ownerMiddleware, auditLogMiddleware];

router.get('/notifications', adminOnly, async (req, res) => {
  try {
    return res.json(await AdminNotification.findForUser(req.user.id));
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.patch('/notifications/read-all', adminOnly, async (req, res) => {
  try {
    await AdminNotification.markAllRead(req.user.id);
    return res.json(await AdminNotification.findForUser(req.user.id));
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.patch('/notifications/:id/read', adminOnly, async (req, res) => {
  try {
    const notification = await AdminNotification.markRead(req.params.id, req.user.id);
    if (!notification) return res.status(404).json({ message: 'Notification not found.' });
    return res.json({ notification });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.patch('/audit-log/:id/review', adminOnly, async (req, res) => {
  const { status, notes = '' } = req.body || {};
  if (!['open', 'in_review', 'resolved'].includes(status)) return res.status(400).json({ message: 'Choose a valid review status.' });
  if (typeof notes !== 'string' || notes.trim().length > 2000) return res.status(400).json({ message: 'Review notes must be 2,000 characters or fewer.' });
  try {
    const entry = await db.prepare('SELECT id FROM audit_logs WHERE id = ?').get(req.params.id);
    if (!entry) return res.status(404).json({ message: 'Audit event not found.' });
    const review = await AuditLog.saveReview({ auditLogId: req.params.id, status, notes: notes.trim(), reviewerId: req.user.id });
    return res.json({ review });
  } catch (error) { console.error(error); return res.status(500).json({ message: 'Could not save audit review.' }); }
});
router.get('/audit-log', adminOnly, async (req, res) => {
  // Audit review state must always be read from the database, never a browser/proxy cache.
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  const limit = req.query.limit === undefined ? 100 : Number(req.query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
    return res.status(400).json({ message: 'Choose a limit between 1 and 200.' });
  }
  try {
    return res.json({ entries: await AuditLog.findRecent(limit) });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

function moderationError(message) {
  const error = new Error(message);
  error.code = 'MODERATION_CONFLICT';
  return error;
}

function handleModerationError(res, error) {
  if (error.code === 'MODERATION_CONFLICT') {
    return res.status(409).json({ message: error.message });
  }
  console.error(error);
  return res.status(500).json({ message: 'Server error' });
}

router.get('/overview', adminOnly, async (req, res) => {
  try {
    const [reports, moderationReports, listings, users] = await Promise.all([
      db.prepare("SELECT COUNT(*) AS count FROM listing_reports WHERE status = 'pending'").get(),
      db.prepare("SELECT COUNT(*) AS count FROM moderation_reports WHERE status = 'pending'").get(),
      db.prepare(`
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN l.status = 'active' AND COALESCE(u.is_suspended, 0) = 0 THEN 1 ELSE 0 END) AS active,
          SUM(CASE WHEN l.status = 'removed' THEN 1 ELSE 0 END) AS removed,
          SUM(CASE WHEN EXISTS (SELECT 1 FROM listing_reports r WHERE r.listing_id = l.id AND r.status = 'pending') THEN 1 ELSE 0 END) AS under_review
        FROM listings l
        LEFT JOIN users u ON u.id = l.seller_id
      `).get(),
      db.prepare('SELECT COUNT(*) AS count FROM users WHERE is_suspended = 1').get(),
    ]);
    return res.json({
      pendingReports: Number(reports?.count || 0) + Number(moderationReports?.count || 0),
      activeListings: Number(listings?.active || 0),
      totalListings: Number(listings?.total || 0),
      removedListings: Number(listings?.removed || 0),
      reviewListings: Number(listings?.under_review || 0),
      suspendedUsers: Number(users?.count || 0),
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.get('/reports', adminOnly, async (req, res) => {
  const status = req.query.status || 'pending';
  if (!['pending', 'dismissed', 'actioned'].includes(status)) {
    return res.status(400).json({ message: 'Choose a valid report status.' });
  }
  try {
    const [listingReports, userAndMessageReports, automaticFlags] = await Promise.all([
      ListingReport.findAll(status),
      ModerationReport.findAll(status),
      db.prepare(`
        SELECT f.id, f.listing_id, f.seller_id, f.risk_type, f.risk_score,
               f.details, f.status, f.created_at, l.title AS listing_title,
               u.name AS seller_name
        FROM listing_risk_flags f
        LEFT JOIN listings l ON l.id = f.listing_id
        LEFT JOIN users u ON u.id = f.seller_id
        WHERE f.status = ?
        ORDER BY f.created_at DESC
        LIMIT 200
      `).all(status),
    ]);
    const reports = [
      ...listingReports.map((report) => ({ ...report, report_type: 'listing' })),
      ...userAndMessageReports,
      ...automaticFlags.map((flag) => ({
        ...flag,
        report_type: 'auto_listing_risk',
        reason: flag.risk_type,
        details: (() => {
          try { return typeof flag.details === 'string' ? JSON.parse(flag.details) : flag.details; }
          catch { return {}; }
        })(),
      })),
    ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 200);
    return res.json({ reports });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.patch('/reports/:id', adminOnly, async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const { action, note } = body;
  if (!['dismiss', 'remove_listing', 'suspend_seller'].includes(action)) {
    return res.status(400).json({ message: 'Choose a valid moderation action.' });
  }
  if (note !== undefined && (typeof note !== 'string' || note.trim().length > 500)) {
    return res.status(400).json({ message: 'Moderator notes must be 500 characters or fewer.' });
  }

  try {
    const result = await runTransaction(async () => {
      const report = await ListingReport.findById(req.params.id);
      if (!report || report.status !== 'pending') {
        throw moderationError('This report has already been reviewed or no longer exists.');
      }

      let actionName = 'dismiss_report';
      let noteValue = note?.trim() || null;
      if (action === 'remove_listing') {
        const listing = await Listing.findById(report.listing_id);
        if (!listing) throw moderationError('The reported listing no longer exists.');
        if (listing.status === 'active' && !await Listing.setModerationStatus(listing.id, 'removed')) {
          throw moderationError('The listing could not be removed.');
        }
        if (listing.status === 'sold') throw moderationError('Sold listings cannot be removed through this action.');
        actionName = 'remove_listing';
      } else if (action === 'suspend_seller') {
        const listing = await Listing.findById(report.listing_id);
        if (!listing) throw moderationError('The reported listing no longer exists.');
        const seller = await User.findById(listing.seller_id);
        if (!seller) throw moderationError('The listing owner no longer exists.');
        if (seller.is_admin || seller.id === req.user.id) {
          throw moderationError('Administrator accounts cannot be suspended through a listing report.');
        }
        if (!seller.is_suspended && !await User.setSuspended(seller.id, true, noteValue || 'Suspended after a listing report.')) {
          throw moderationError('The account could not be suspended.');
        }
        noteValue = noteValue || 'Suspended after a listing report.';
        actionName = 'suspend_user';
      }

      const nextStatus = action === 'dismiss' ? 'dismissed' : 'actioned';
      if (!(await ListingReport.resolve(report.id, req.user.id, nextStatus, noteValue)).changes) {
        throw moderationError('This report has already been reviewed.');
      }
      await ModerationAction.create({
        adminId: req.user.id,
        action: actionName,
        targetType: 'report',
        targetId: report.id,
        reason: noteValue || report.reason,
      });
      return { id: report.id, status: nextStatus };
    });
    return res.json({ report: result });
  } catch (error) {
    return handleModerationError(res, error);
  }
});


router.patch('/moderation-reports/:id', adminOnly, async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const { action, note } = body;
  if (!['dismiss', 'suspend_user'].includes(action)) {
    return res.status(400).json({ message: 'Choose a valid moderation action.' });
  }
  if (note !== undefined && (typeof note !== 'string' || note.trim().length > 500)) {
    return res.status(400).json({ message: 'Moderator notes must be 500 characters or fewer.' });
  }
  try {
    const report = await ModerationReport.resolve(req.params.id, req.user.id, action, note?.trim() || null);
    if (!report) return res.status(409).json({ message: 'This report has already been reviewed or no longer exists.' });
    return res.json({ report });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.patch('/listing-risk-flags/:id', adminOnly, async (req, res) => {
  const { action, note } = req.body || {};
  if (!['dismiss', 'remove_listing', 'suspend_seller'].includes(action)) {
    return res.status(400).json({ message: 'Choose a valid moderation action.' });
  }
  if (note !== undefined && (typeof note !== 'string' || note.trim().length > 500)) {
    return res.status(400).json({ message: 'Moderator notes must be 500 characters or fewer.' });
  }
  try {
    const flag = await db.prepare("SELECT * FROM listing_risk_flags WHERE id = ? AND status = 'pending'").get(req.params.id);
    if (!flag) return res.status(409).json({ message: 'This automatic flag has already been reviewed.' });
    if (action === 'remove_listing') {
      const listing = await Listing.findById(flag.listing_id);
      if (!listing) return res.status(404).json({ message: 'Listing not found.' });
      if (listing.status === 'active' && !await Listing.setModerationStatus(listing.id, 'removed')) {
        return res.status(409).json({ message: 'The listing could not be removed.' });
      }
      if (listing.status === 'sold') return res.status(409).json({ message: 'Sold listings cannot be removed.' });
    }
    if (action === 'suspend_seller') {
      const seller = await User.findById(flag.seller_id);
      if (!seller || seller.is_admin || seller.id === req.user.id) {
        return res.status(403).json({ message: 'This seller cannot be suspended.' });
      }
      if (!seller.is_suspended && !await User.setSuspended(seller.id, true, note?.trim() || 'Suspended after automatic listing risk review.')) {
        return res.status(500).json({ message: 'The account could not be suspended.' });
      }
    }
    const nextStatus = action === 'dismiss' ? 'dismissed' : 'actioned';
    const result = await db.prepare("UPDATE listing_risk_flags SET status = ?, reviewed_at = now() WHERE id = ? AND status = 'pending'").run(nextStatus, req.params.id);
    if (!result.changes) return res.status(409).json({ message: 'This automatic flag has already been reviewed.' });
    await ModerationAction.create({
      adminId: req.user.id,
      action: action === 'dismiss' ? 'dismiss_automatic_listing_flag' : action,
      targetType: 'listing',
      targetId: flag.listing_id,
      reason: note?.trim() || `Automatic risk flag: ${flag.risk_type} (score ${flag.risk_score}).`,
    });
    return res.json({ flag: { id: flag.id, status: nextStatus } });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.get('/listings', adminOnly, async (req, res) => {
  const status = req.query.status || 'active';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  if (!['all', 'review', 'active', 'removed', 'sold', 'unavailable', 'expired'].includes(status) || search.length > 100) {
    return res.status(400).json({ message: 'Choose valid listing filters.' });
  }
  try {
    return res.json({ listings: await Listing.findForModeration({ status, search }) });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.get('/listings/:id/details', adminOnly, async (req, res) => {
  try {
    const listing = await Listing.findById(req.params.id);
    if (!listing) return res.status(404).json({ message: 'Listing not found.' });
    const [reports, moderationHistory] = await Promise.all([
      ListingReport.findForListing(listing.id),
      ModerationAction.findForTarget('listing', listing.id),
    ]);
    return res.json({ listing, reports, moderationHistory });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Could not load listing moderation details.' });
  }
});

router.patch('/listings/:id', adminOnly, async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const { status, reason } = body;
  if (!['active', 'removed'].includes(status)) {
    return res.status(400).json({ message: 'Choose active or removed as the listing status.' });
  }
  if (typeof reason !== 'string' || reason.trim().length < 3 || reason.trim().length > 500) {
    return res.status(400).json({ message: 'Provide a moderation reason between 3 and 500 characters.' });
  }
  try {
    const result = await runTransaction(async () => {
      const listing = await Listing.findById(req.params.id);
      if (!listing) throw moderationError('Listing not found.');
      const updatedListing = await Listing.setModerationStatus(listing.id, status);
      if (!updatedListing) {
        throw moderationError('Only active listings can be removed, and only removed listings can be restored.');
      }
      await ModerationAction.create({
        adminId: req.user.id,
        action: status === 'removed' ? 'remove_listing' : 'restore_listing',
        targetType: 'listing',
        targetId: listing.id,
        reason: reason.trim(),
      });
      return updatedListing;
    });
    return res.json({ listing: result });
  } catch (error) {
    return handleModerationError(res, error);
  }
});

router.get('/users', adminOnly, async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  if (search.length > 100) return res.status(400).json({ message: 'Search must be 100 characters or fewer.' });
  try {
    // Read the Trusted Seller flag directly from the live database and
    // normalize it to 0/1 so the admin UI never mistakes an enabled flag
    // for a missing/false value.
    const users = await db.prepare(`
      SELECT id, name, email, is_admin, is_owner, is_suspended,
             suspension_reason,
             CASE
               WHEN LOWER(CAST(COALESCE(trusted_seller, 0) AS TEXT)) IN ('1', 'true', 't', 'yes')
               THEN 1 ELSE 0
             END AS trusted_seller,
             created_at
      FROM users
      WHERE (? = '' OR name LIKE ? OR email LIKE ?)
      ORDER BY is_suspended DESC, created_at DESC
      LIMIT 100
    `).all(search, `%${search}%`, `%${search}%`);
    return res.json({ users });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.patch('/users/:id', adminOnly, async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const { suspended, reason } = body;
  if (typeof suspended !== 'boolean') {
    return res.status(400).json({ message: 'Choose whether this account should be suspended.' });
  }
  if (typeof reason !== 'string' || reason.trim().length < 3 || reason.trim().length > 500) {
    return res.status(400).json({ message: 'Provide a moderation reason between 3 and 500 characters.' });
  }
  try {
    const result = await runTransaction(async () => {
      const target = await User.findById(req.params.id);
      if (!target) throw moderationError('User not found.');
      if (target.is_admin || target.id === req.user.id) {
        throw moderationError('Administrator accounts cannot be suspended or restored here.');
      }
      if (Boolean(target.is_suspended) === suspended) {
        throw moderationError(suspended ? 'This account is already suspended.' : 'This account is not suspended.');
      }
      const updatedUser = await User.setSuspended(target.id, suspended, reason.trim());
      if (!updatedUser) throw moderationError('The account could not be updated.');
      await ModerationAction.create({
        adminId: req.user.id,
        action: suspended ? 'suspend_user' : 'restore_user',
        targetType: 'user',
        targetId: target.id,
        reason: reason.trim(),
      });
      return {
        id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email,
        is_suspended: Boolean(updatedUser.is_suspended),
        suspension_reason: updatedUser.suspension_reason,
      };
    });
    return res.json({ user: result });
  } catch (error) {
    return handleModerationError(res, error);
  }
});

router.patch('/users/:id/trusted-seller', adminOnly, async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const { trusted, reason } = body;
  if (typeof trusted !== 'boolean') {
    return res.status(400).json({ message: 'Choose whether this account should be a Trusted Seller.' });
  }
  if (typeof reason !== 'string' || reason.trim().length < 3 || reason.trim().length > 500) {
    return res.status(400).json({ message: 'Provide a reason between 3 and 500 characters.' });
  }

  try {
    const updatedUser = await db.transaction(async (tx) => {
      const target = await tx.prepare(
        'SELECT id, name, email, trusted_seller FROM users WHERE id = ?'
      ).get(req.params.id);
      if (!target) throw moderationError('User not found.');
      if (Boolean(target.trusted_seller) === trusted) {
        throw moderationError(trusted ? 'This user is already a Trusted Seller.' : 'This user is not a Trusted Seller.');
      }

      const update = await tx.prepare(`
        UPDATE users
        SET trusted_seller = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(trusted ? 1 : 0, target.id);
      if (!update.changes) throw moderationError('Trusted Seller status could not be updated.');

      const savedUser = await tx.prepare(
        'SELECT id, name, email, trusted_seller FROM users WHERE id = ?'
      ).get(target.id);
      await tx.prepare(`
        INSERT INTO moderation_actions (id, admin_id, action, target_type, target_id, reason)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        require('uuid').v4(),
        req.user.id,
        trusted ? 'grant_trusted_seller' : 'revoke_trusted_seller',
        'user',
        target.id,
        reason.trim(),
      );
      return savedUser;
    });

    return res.json({
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email,
        trusted_seller: Boolean(updatedUser.trusted_seller),
      },
    });
  } catch (error) {
    return handleModerationError(res, error);
  }
});

router.patch('/users/:id/role', ownerOnly, async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const { is_admin: isAdmin, reason } = body;
  if (typeof isAdmin !== 'boolean') {
    return res.status(400).json({ message: 'Choose whether this user should have administrator access.' });
  }
  if (typeof reason !== 'string' || reason.trim().length < 3 || reason.trim().length > 500) {
    return res.status(400).json({ message: 'Provide a reason between 3 and 500 characters.' });
  }
  try {
    const result = await runTransaction(async () => {
      const target = await User.findById(req.params.id);
      if (!target) throw moderationError('User not found.');
      if (target.is_owner || target.id === req.user.id) {
        throw moderationError('Owner access cannot be changed here.');
      }
      if (Boolean(target.is_admin) === isAdmin) {
        throw moderationError(isAdmin ? 'This user is already an administrator.' : 'This user is not an administrator.');
      }
      const updatedUser = await User.setAdmin(target.id, isAdmin);
      if (!updatedUser) throw moderationError('Administrator access could not be updated.');
      await ModerationAction.create({
        adminId: req.user.id,
        action: isAdmin ? 'grant_admin' : 'revoke_admin',
        targetType: 'user',
        targetId: target.id,
        reason: reason.trim(),
      });
      return {
        id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email,
        is_admin: Boolean(updatedUser.is_admin),
        is_owner: Boolean(updatedUser.is_owner),
      };
    });
    return res.json({ user: result });
  } catch (error) {
    return handleModerationError(res, error);
  }
});

module.exports = router;
