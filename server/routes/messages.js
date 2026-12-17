const express = require('express');
const router = express.Router();
require('../middleware/wrapAsyncRoutes')(router);
const Message = require('../models/Message');
const ModerationReport = require('../models/ModerationReport');
const Listing = require('../models/Listing');
const db = require('../config/database');
const Sale = require('../models/Sale');
const UserNotification = require('../models/UserNotification');
const runTransaction = require('../services/runTransaction');
const { authMiddleware } = require('../middleware/auth');
const auditLogMiddleware = require('../middleware/auditLog');

function sendWorkflowError(res, error) {
  if (error.status) {
    return res.status(error.status).json({ message: error.message });
  }
  console.error(error);
  return res.status(500).json({ message: 'Server error' });
}


// Presence heartbeat: a user is online while their last heartbeat is within two minutes.
router.post('/presence', authMiddleware, async (req, res) => {
  await db.prepare(`INSERT INTO message_presence (user_id, last_seen) VALUES (?, ?)
    ON CONFLICT(user_id) DO UPDATE SET last_seen = excluded.last_seen`).run(req.user.id, Date.now());
  res.json({ ok: true, last_seen: Date.now() });
});

router.get('/presence/:userId', authMiddleware, async (req, res) => {
  const participant = await db.prepare(`SELECT 1 FROM conversations
    WHERE (buyer_id = ? AND seller_id = ?) OR (seller_id = ? AND buyer_id = ?) LIMIT 1`)
    .get(req.user.id, req.params.userId, req.user.id, req.params.userId);
  if (!participant) return res.status(404).json({ message: 'Conversation not found' });
  const presence = await db.prepare('SELECT last_seen FROM message_presence WHERE user_id = ?').get(req.params.userId);
  const lastSeen = Number(presence?.last_seen || 0);
  res.json({ is_online: lastSeen > Date.now() - 120000, last_seen: lastSeen || null });
});

router.post('/typing', authMiddleware, async (req, res) => {
  const { listing_id, other_user_id, is_typing } = req.body || {};
  if (!listing_id || !other_user_id) return res.status(400).json({ message: 'Conversation details are required' });
  const listing = await Listing.findById(listing_id);
  if (!listing) return res.status(404).json({ message: 'Listing not found' });
  const buyerId = req.user.id === listing.seller_id ? other_user_id : req.user.id;
  const sellerId = listing.seller_id;
  if (req.user.id !== buyerId && req.user.id !== sellerId) return res.status(403).json({ message: 'Not a conversation participant' });
  const conversation = await Message.findConversationByListing(listing_id, buyerId, sellerId);
  if (!conversation || (other_user_id !== buyerId && other_user_id !== sellerId) || other_user_id === req.user.id) {
    return res.status(404).json({ message: 'Conversation not found' });
  }
  const expiry = is_typing ? Date.now() + 6000 : 0;
  await db.prepare(`INSERT INTO message_typing (conversation_id, user_id, expires_at) VALUES (?, ?, ?)
    ON CONFLICT(conversation_id, user_id) DO UPDATE SET expires_at = excluded.expires_at`)
    .run(conversation.id, req.user.id, expiry);
  res.json({ ok: true });
});

router.get('/typing', authMiddleware, async (req, res) => {
  const { listing_id, other_user_id } = req.query;
  if (!listing_id || !other_user_id) return res.status(400).json({ message: 'Conversation details are required' });
  const listing = await Listing.findById(listing_id);
  if (!listing) return res.status(404).json({ message: 'Listing not found' });
  const buyerId = req.user.id === listing.seller_id ? other_user_id : req.user.id;
  const conversation = await Message.findConversationByListing(listing_id, buyerId, listing.seller_id);
  if (!conversation || other_user_id === req.user.id) return res.status(404).json({ message: 'Conversation not found' });
  const row = await db.prepare('SELECT expires_at FROM message_typing WHERE conversation_id = ? AND user_id = ?').get(conversation.id, other_user_id);
  res.json({ is_typing: Number(row?.expires_at || 0) > Date.now() });
});

// Upload one image to the server's persistent uploads directory. Only image formats are accepted.
router.post('/attachments', authMiddleware, async (req, res) => {
  try {
    const { listing_id, receiver_id, image } = req.body || {};
    if (!listing_id || !receiver_id || typeof image !== 'string') {
      return res.status(400).json({ message: 'Conversation and image are required' });
    }
    const listing = await Listing.findById(listing_id);
    if (!listing || receiver_id === req.user.id || (req.user.id !== listing.seller_id && receiver_id !== listing.seller_id)) {
      return res.status(403).json({ message: 'Invalid conversation' });
    }
    const buyerId = req.user.id === listing.seller_id ? receiver_id : req.user.id;
    if (!await Message.findConversationByListing(listing_id, buyerId, listing.seller_id)) {
      return res.status(404).json({ message: 'Conversation not found' });
    }
    const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(image);
    if (!match) return res.status(400).json({ message: 'Choose a JPG, PNG, WEBP or GIF image.' });
    const buffer = Buffer.from(match[2], 'base64');
    if (!buffer.length || buffer.length > 5 * 1024 * 1024) {
      return res.status(400).json({ message: 'Images must be 5 MB or smaller.' });
    }
    // Keep attachments in the same persistent database-backed format used by listing photos.
    res.status(201).json({ attachment_url: `data:${match[1]};base64,${buffer.toString('base64')}` });
  } catch (error) {
    console.error('Message attachment upload failed:', error);
    res.status(500).json({ message: 'Could not upload image' });
  }
});

// Create or return the buyer's conversation for a listing.
router.post('/conversations', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const { listing_id } = req.body;
    if (!listing_id) {
      return res.status(400).json({ message: 'listing_id is required' });
    }

    const listing = await Listing.findById(listing_id);
    if (!listing) {
      return res.status(404).json({ message: 'Listing not found' });
    }
    if (listing.status !== 'active' || listing.seller_suspended) {
      return res.status(409).json({ message: 'This listing is no longer available' });
    }
    if (listing.seller_id === req.user.id) {
      return res.status(400).json({ message: 'You cannot start a conversation with yourself' });
    }
    const blocked = await db.prepare('SELECT 1 FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1')
      .get(req.user.id, listing.seller_id, listing.seller_id, req.user.id);
    if (blocked) return res.status(403).json({ code: 'USER_BLOCKED', message: 'Messaging is unavailable because one of you has blocked the other.' });

    const conversation = await Message.createConversation(listing_id, req.user.id, listing.seller_id);
    res.status(200).json({ conversation });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});


router.post('/:messageId/report', authMiddleware, async (req, res) => {
  const allowedReasons = ['scam', 'harassment', 'spam', 'threats', 'inappropriate', 'other'];
  const { reason, details } = req.body || {};
  if (!allowedReasons.includes(reason)) {
    return res.status(400).json({ message: 'Choose a valid reason for this report.' });
  }
  if (details !== undefined && (typeof details !== 'string' || details.trim().length > 1000)) {
    return res.status(400).json({ message: 'Report details must be 1,000 characters or fewer.' });
  }
  const message = await Message.findById(req.params.messageId);
  if (!message) return res.status(404).json({ message: 'Message not found.' });
  if (message.receiver_id !== req.user.id || message.sender_id === req.user.id) {
    return res.status(403).json({ message: 'You can only report a message sent to you by another user.' });
  }
  try {
    const report = await ModerationReport.create({
      reportType: 'message',
      reporterId: req.user.id,
      targetUserId: message.sender_id,
      messageId: message.id,
      listingId: message.listing_id,
      reason,
      details: typeof details === 'string' ? details.trim() : '',
    });
    return res.status(201).json({ report: { id: report.id, status: report.status } });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' || error.code === '23505') {
      return res.status(409).json({ code: 'REPORT_ALREADY_EXISTS', message: 'You have already reported this message.' });
    }
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

// Send a message
router.post('/', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const { listing_id, receiver_id, content, attachment_url } = req.body;

    if (!listing_id || !receiver_id || (typeof content !== 'string') || (attachment_url !== undefined && attachment_url !== null && typeof attachment_url !== 'string')) {
      return res.status(400).json({ message: 'listing_id, receiver_id, and content are required' });
    }

    const listing = await Listing.findById(listing_id);
    if (!listing) {
      return res.status(404).json({ message: 'Listing not found' });
    }
    if (listing.seller_suspended) {
      return res.status(409).json({ message: 'This account is currently unavailable for messaging.' });
    }
    if (req.user.id === receiver_id) {
      return res.status(400).json({ message: 'You cannot send a message to yourself' });
    }
    const blocked = await db.prepare('SELECT 1 FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1')
      .get(req.user.id, receiver_id, receiver_id, req.user.id);
    if (blocked) return res.status(403).json({ code: 'USER_BLOCKED', message: 'You cannot message this user.' });
    if (req.user.id !== listing.seller_id && receiver_id !== listing.seller_id) {
      return res.status(400).json({ message: 'You can only message the other participant in this listing chat' });
    }
    const buyerId = req.user.id === listing.seller_id ? receiver_id : req.user.id;
    if (!await Message.findConversationByListing(listing_id, buyerId, listing.seller_id)) {
      return res.status(404).json({ message: 'Conversation not found' });
    }
    if (attachment_url && (attachment_url.length > 7000000 || !/^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(attachment_url))) {
      return res.status(400).json({ message: 'Invalid message attachment' });
    }
    if (!content.trim() && !attachment_url) {
      return res.status(400).json({ message: 'Message content cannot be empty' });
    }

    const id = require('uuid').v4();
    // Persist the message as the primary operation. A notification failure must
    // never roll back a message the sender has already submitted.
    const message = await Message.create({
      id,
      listing_id,
      sender_id: req.user.id,
      receiver_id,
      content: content.trim(),
      attachment_url: attachment_url || null,
    });

    try {
      await UserNotification.create({
        userId: receiver_id,
        type: 'message',
        actorId: req.user.id,
        targetType: 'listing',
        targetId: listing_id,
        data: { listing_title: listing.title },
      });
    } catch (notificationError) {
      console.error('Message saved, but notification creation failed:', notificationError);
    }

    return res.status(201).json({ message });
  } catch (error) {
    console.error('Message send failed:', error);
    return res.status(500).json({ message: error.message || 'Could not send message' });
  }
});

// Get conversation for a listing between two users
router.get('/conversation/:listingId', authMiddleware, async (req, res) => {
  try {
    const { listingId } = req.params;
    const { otherUserId } = req.query;

    if (!otherUserId) {
      return res.status(400).json({ message: 'otherUserId is required' });
    }

    const listing = await Listing.findById(listingId);
    if (!listing) {
      return res.status(404).json({ message: 'Listing not found' });
    }
    if (req.user.id !== listing.seller_id && otherUserId !== listing.seller_id) {
      return res.status(404).json({ message: 'Conversation not found' });
    }
    const buyerId = req.user.id === listing.seller_id ? otherUserId : req.user.id;
    if (!await Message.findConversationByListing(listingId, buyerId, listing.seller_id)) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    if (req.query.afterMessageId) {
      const messages = await Message.findMessagesAfter(
        listingId, req.user.id, otherUserId, req.query.afterMessageId
      );
      await db.prepare('UPDATE messages SET is_read = 1 WHERE listing_id = ? AND sender_id = ? AND receiver_id = ? AND is_read = 0')
        .run(listingId, otherUserId, req.user.id);
      return res.json({ messages });
    }

    if (req.query.workflowOnly === 'true') {
      const workflow = await Sale.conversationState(listingId, buyerId, listing.seller_id);
      return res.json(workflow);
    }

    const [messages, workflow] = await Promise.all([
      Message.findConversation(listingId, req.user.id, otherUserId),
      Sale.conversationState(listingId, buyerId, listing.seller_id),
    ]);
    await db.prepare('UPDATE messages SET is_read = 1 WHERE listing_id = ? AND sender_id = ? AND receiver_id = ? AND is_read = 0')
      .run(listingId, otherUserId, req.user.id);
    res.json({ messages, ...workflow });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

router.post('/conversation/:listingId/offers', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const { listingId } = req.params;
    const amount = typeof req.body.amount === 'string' && req.body.amount.trim()
      ? Number(req.body.amount)
      : req.body.amount;
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0
      || amount > 1000000000 || Number(amount.toFixed(2)) !== amount) {
      return res.status(400).json({ message: 'Offer amount must be a positive amount with up to two decimal places' });
    }

    const listing = await Listing.findById(listingId);
    if (!listing) {
      return res.status(404).json({ message: 'Listing not found' });
    }
    if (listing.status !== 'active' || listing.seller_suspended) {
      return res.status(409).json({ message: 'This listing is no longer available for offers.' });
    }
    if (listing.seller_id === req.user.id) {
      return res.status(400).json({ message: 'You cannot make an offer on your own listing' });
    }
    if (!await Message.findConversationByListing(listingId, req.user.id, listing.seller_id)) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    const offer = await runTransaction(async () => {
      const created = await Sale.createOffer({
        listingId,
        buyerId: req.user.id,
        sellerId: listing.seller_id,
        amount,
      });
      await UserNotification.create({
        userId: listing.seller_id,
        type: 'offer',
        actorId: req.user.id,
        targetType: 'listing',
        targetId: listingId,
        data: { listing_title: listing.title, amount },
      });
      return created;
    });
    res.status(201).json({ offer });
  } catch (error) {
    sendWorkflowError(res, error);
  }
});

router.delete('/offers/:offerId', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const result = await Sale.withdrawOffer(req.params.offerId, req.user.id);
    return res.json(result);
  } catch (error) {
    return sendWorkflowError(res, error);
  }
});

router.put('/offers/:offerId/respond', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const { action } = req.body;
    if (!['accept', 'decline'].includes(action)) {
      return res.status(400).json({ message: 'Choose accept or decline' });
    }
    const result = await Sale.respondToOffer(req.params.offerId, req.user.id, action);
    res.json(result);
  } catch (error) {
    sendWorkflowError(res, error);
  }
});

router.put('/sales/:saleId/confirm', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const sale = await Sale.confirmPurchase(req.params.saleId, req.user.id);
    res.json({ sale });
  } catch (error) {
    sendWorkflowError(res, error);
  }
});

router.post('/sales/:saleId/reviews', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const rating = Number(req.body.rating);
    const comment = req.body.comment === undefined ? '' : req.body.comment;
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ message: 'Rating must be a whole number from 1 to 5' });
    }
    if (typeof comment !== 'string' || comment.trim().length > 1000) {
      return res.status(400).json({ message: 'Review comments must be 1000 characters or fewer' });
    }

    const review = await Sale.createReview({
      saleId: req.params.saleId,
      reviewerId: req.user.id,
      rating,
      comment: comment.trim(),
    });
    res.status(201).json({ review });
  } catch (error) {
    sendWorkflowError(res, error);
  }
});

// Get all conversations for a user
router.get('/conversations', authMiddleware, async (req, res) => {
  try {
    const conversations = await Message.findConversationsByUser(req.user.id);
    res.json({ conversations });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Mark message as read
router.put('/:messageId/read', authMiddleware, async (req, res) => {
  try {
    await Message.markAsRead(req.params.messageId, req.user.id);
    res.json({ message: 'Message marked as read' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get unread count
router.get('/unread-count', authMiddleware, async (req, res) => {
  try {
    const count = await Message.unreadCount(req.user.id);
    res.json({ count });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;