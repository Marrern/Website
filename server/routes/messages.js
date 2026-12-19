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
const { authMiddleware, adminMiddleware } = require('../middleware/auth');
const auditLogMiddleware = require('../middleware/auditLog');
const { uploadImage } = require('../services/mediaStorage');

const liveMessageClients = new Map();

function publishMessageEvent(userId, payload) {
  const clients = liveMessageClients.get(String(userId));
  if (!clients) return;
  const frame = `event: message\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const response of clients) {
    try { response.write(frame); } catch { clients.delete(response); }
  }
}

// Authenticated Server-Sent Events stream for instant message delivery.
router.get('/events', authMiddleware, (req, res) => {
  const userId = String(req.user.id);
  res.status(200);
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  res.write('retry: 3000\n\n');

  if (!liveMessageClients.has(userId)) liveMessageClients.set(userId, new Set());
  const clients = liveMessageClients.get(userId);
  clients.add(res);
  const heartbeat = setInterval(() => {
    if (!res.writableEnded) res.write(': keep-alive\n\n');
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(res);
    if (!clients.size) liveMessageClients.delete(userId);
  });
});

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
    WHERE (buyer_id = ? AND seller_id = ?) OR (seller_id = ? AND buyer_id = ?)
    UNION ALL
    SELECT 1 FROM admin_conversations
    WHERE (admin_id = ? AND user_id = ?) OR (admin_id = ? AND user_id = ?)
    LIMIT 1`)
    .get(req.user.id, req.params.userId, req.user.id, req.params.userId,
      req.user.id, req.params.userId, req.params.userId, req.user.id);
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

// Upload one image to private Supabase Storage. Only conversation participants can upload.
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
    const attachmentUrl = await uploadImage('message-media', 'attachments', image, req.user.id, false);
    res.status(201).json({ attachment_url: attachmentUrl });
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


// Create an administrator-to-member conversation that does not depend on a listing.
router.post('/admin-conversations/:userId', authMiddleware, adminMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const target = await db.prepare('SELECT id, name, avatar FROM users WHERE id = ?').get(req.params.userId);
    if (!target) return res.status(404).json({ message: 'User not found' });
    if (target.id === req.user.id) return res.status(400).json({ message: 'You cannot message yourself' });

    const id = require('uuid').v4();
    await db.prepare(`INSERT INTO admin_conversations (id, admin_id, user_id)
      VALUES (?, ?, ?)
      ON CONFLICT (admin_id, user_id) DO NOTHING`).run(id, req.user.id, target.id);
    const conversation = await db.prepare(`SELECT id, admin_id, user_id, created_at
      FROM admin_conversations WHERE admin_id = ? AND user_id = ?`).get(req.user.id, target.id);
    return res.status(200).json({
      conversation: {
        ...conversation,
        type: 'admin',
        admin_conversation_id: conversation.id,
        other_user_id: target.id,
        other_user_name: target.name,
        other_user_avatar: target.avatar,
        listing_title: 'SUQ Support',
      },
    });
  } catch (error) {
    console.error('Admin conversation creation failed:', error);
    return res.status(500).json({ message: 'Could not open this conversation' });
  }
});

// Fetch the messages in an administrator conversation. Only its two participants can access it.
router.get('/admin-conversations/:conversationId', authMiddleware, async (req, res) => {
  try {
    const conversation = await db.prepare(`SELECT id, admin_id, user_id
      FROM admin_conversations WHERE id = ?`).get(req.params.conversationId);
    if (!conversation || (req.user.id !== conversation.admin_id && req.user.id !== conversation.user_id)) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    const params = [conversation.id];
    let cursorFilter = '';
    if (req.query.afterMessageId) {
      cursorFilter = `AND m.created_at >= (
        SELECT cursor.created_at FROM admin_messages cursor
        WHERE cursor.id = ? AND cursor.conversation_id = ?
      ) AND m.id <> ?`;
      params.push(req.query.afterMessageId, conversation.id, req.query.afterMessageId);
    }
    params.push(200);
    const messages = await db.prepare(`SELECT m.*, sender.name AS sender_name
      FROM admin_messages m
      JOIN users sender ON sender.id = m.sender_id
      WHERE m.conversation_id = ? ${cursorFilter}
      ORDER BY m.created_at ASC, m.id ASC
      LIMIT ?`).all(...params);

    await db.prepare(`UPDATE admin_messages SET is_read = 1
      WHERE conversation_id = ? AND receiver_id = ? AND is_read = 0`)
      .run(conversation.id, req.user.id);
    return res.json({ messages });
  } catch (error) {
    console.error('Admin conversation load failed:', error);
    return res.status(500).json({ message: 'Could not load this conversation' });
  }
});

// Send a text message in an administrator conversation. Attachments and listing workflows
// remain available only in listing-based conversations.
router.post('/admin-conversations/:conversationId/messages', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (!content || content.length > 5000) {
      return res.status(400).json({ message: 'Messages must contain between 1 and 5,000 characters' });
    }
    const conversation = await db.prepare(`SELECT id, admin_id, user_id
      FROM admin_conversations WHERE id = ?`).get(req.params.conversationId);
    if (!conversation || (req.user.id !== conversation.admin_id && req.user.id !== conversation.user_id)) {
      return res.status(404).json({ message: 'Conversation not found' });
    }
    const receiverId = req.user.id === conversation.admin_id
      ? conversation.user_id
      : conversation.admin_id;
    const id = require('uuid').v4();
    await db.prepare(`INSERT INTO admin_messages
      (id, conversation_id, sender_id, receiver_id, content)
      VALUES (?, ?, ?, ?, ?)`).run(id, conversation.id, req.user.id, receiverId, content);
    await db.prepare('UPDATE admin_conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .run(conversation.id);
    const message = await db.prepare(`SELECT m.*, sender.name AS sender_name
      FROM admin_messages m JOIN users sender ON sender.id = m.sender_id
      WHERE m.id = ?`).get(id);

    try {
      await UserNotification.create({
        userId: receiverId,
        type: 'message',
        actorId: req.user.id,
        targetType: 'admin_conversation',
        targetId: conversation.id,
        data: { listing_title: 'SUQ Support', conversation_id: conversation.id },
      });
    } catch (notificationError) {
      console.error('Admin message saved, but notification creation failed:', notificationError);
    }
    publishMessageEvent(receiverId, {
      type: 'admin',
      admin_conversation_id: conversation.id,
      message,
    });
    return res.status(201).json({ message });
  } catch (error) {
    console.error('Admin message send failed:', error);
    return res.status(500).json({ message: 'Could not send this message' });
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
    if (attachment_url && (attachment_url.length > 2000 || !( /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(attachment_url) || /^https:\/\/[^/]+\/storage\/v1\/object\/sign\/message-media\//.test(attachment_url) ))) {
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

    publishMessageEvent(receiver_id, {
      type: 'listing',
      listing_id,
      message,
    });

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

    // Either participant may propose a price. The conversation remains anchored
    // to its buyer/seller roles; created_by identifies who sent the proposal.
    const sellerIsCreating = listing.seller_id === req.user.id;
    const buyerId = sellerIsCreating ? req.body.other_user_id : req.user.id;
    const sellerId = listing.seller_id;
    if (!buyerId || buyerId === sellerId) {
      return res.status(400).json({ message: 'A valid conversation participant is required.' });
    }
    const conversation = await Message.findConversationByListing(listingId, buyerId, sellerId);
    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }
    if (req.user.id !== buyerId && req.user.id !== sellerId) {
      return res.status(403).json({ message: 'You are not part of this conversation.' });
    }

    const recipientId = req.user.id === buyerId ? sellerId : buyerId;
    const offer = await runTransaction(async () => {
      const created = await Sale.createOffer({
        listingId,
        buyerId,
        sellerId,
        amount,
        createdBy: req.user.id,
      });
      await UserNotification.create({
        userId: recipientId,
        type: 'offer',
        actorId: req.user.id,
        targetType: 'listing',
        targetId: listingId,
        data: { listing_title: listing.title, amount, seller_proposal: sellerIsCreating },
      });
      return created;
    });
    res.status(201).json({ offer });
  } catch (error) {
    sendWorkflowError(res, error);
  }
});

router.post('/offers/:offerId/counter', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const amount = typeof req.body.amount === 'string' && req.body.amount.trim()
      ? Number(req.body.amount) : req.body.amount;
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0
      || amount > 1000000000 || Number(amount.toFixed(2)) !== amount) {
      return res.status(400).json({ message: 'Counter offer must be a positive amount with up to two decimal places' });
    }
    const offer = await Sale.counterOffer(req.params.offerId, req.user.id, amount);
    return res.status(201).json({ offer });
  } catch (error) {
    return sendWorkflowError(res, error);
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

router.put('/sales/:saleId/cancel', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const { reason, details = '' } = req.body;
    const sale = await Sale.cancelPurchase(req.params.saleId, req.user.id, reason, details);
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

// Hide a conversation from the current user's inbox without deleting shared messages.
router.delete('/conversations/:type/:conversationId', authMiddleware, auditLogMiddleware, async (req, res) => {
  const { type, conversationId } = req.params;
  if (!['listing', 'admin'].includes(type)) return res.status(400).json({ message: 'Invalid conversation type' });
  try {
    let participant = false;
    if (type === 'listing') {
      const [listingId, otherUserId] = conversationId.split(':');
      if (!listingId || !otherUserId) return res.status(400).json({ message: 'Invalid conversation' });
      const listing = await Listing.findById(listingId);
      participant = Boolean(listing && (
        (req.user.id === listing.seller_id && otherUserId !== req.user.id) ||
        (req.user.id !== listing.seller_id && otherUserId === listing.seller_id)
      ) && await Message.findConversationByListing(
        listingId, req.user.id === listing.seller_id ? otherUserId : req.user.id, listing.seller_id
      ));
    } else {
      participant = Boolean(await db.prepare('SELECT id FROM admin_conversations WHERE id = ? AND (admin_id = ? OR user_id = ?)').get(conversationId, req.user.id, req.user.id));
    }
    if (!participant) return res.status(404).json({ message: 'Conversation not found' });
    await db.prepare(`INSERT INTO hidden_conversations (user_id, conversation_type, conversation_id, hidden_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, conversation_type, conversation_id)
      DO UPDATE SET hidden_at = CURRENT_TIMESTAMP`).run(req.user.id, type, conversationId);
    return res.json({ ok: true });
  } catch (error) {
    console.error('Conversation delete failed:', error);
    return res.status(500).json({ message: 'Could not delete conversation' });
  }
});

// Get all conversations for a user
router.get('/conversations', authMiddleware, async (req, res) => {
  try {
    const marketplaceConversations = await Message.findConversationsByUser(req.user.id);
    const adminConversations = await db.prepare(`SELECT
        ac.id AS admin_conversation_id,
        ac.admin_id,
        ac.user_id,
        'admin' AS type,
        NULL AS listing_id,
        ac.admin_id AS buyer_id,
        ac.user_id AS seller_id,
        CASE WHEN ac.admin_id = ? THEN ac.user_id ELSE ac.admin_id END AS other_user_id,
        CASE WHEN ac.admin_id = ? THEN member.name ELSE 'SUQ Support' END AS other_user_name,
        CASE WHEN ac.admin_id = ? THEN member.avatar ELSE NULL END AS other_user_avatar,
        'SUQ Support' AS listing_title,
        NULL AS listing_images,
        COALESCE(latest.created_at, ac.updated_at, ac.created_at) AS created_at,
        latest.content AS last_message,
        (SELECT COUNT(*) FROM admin_messages unread
          WHERE unread.conversation_id = ac.id AND unread.receiver_id = ? AND unread.is_read = 0) AS unread_count,
        presence.last_seen AS other_user_last_seen
      FROM admin_conversations ac
      JOIN users member ON member.id = ac.user_id
      LEFT JOIN admin_messages latest ON latest.id = (
        SELECT m.id FROM admin_messages m
        WHERE m.conversation_id = ac.id
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT 1
      )
      LEFT JOIN message_presence presence
        ON presence.user_id = CASE WHEN ac.admin_id = ? THEN ac.user_id ELSE ac.admin_id END
      WHERE (ac.admin_id = ? OR ac.user_id = ?)
        AND NOT EXISTS (
          SELECT 1 FROM hidden_conversations hidden
          WHERE hidden.user_id = ? AND hidden.conversation_type = 'admin'
            AND hidden.conversation_id = ac.id
            AND COALESCE(latest.created_at, ac.updated_at, ac.created_at) <= hidden.hidden_at
        )`)
      .all(req.user.id, req.user.id, req.user.id, req.user.id, req.user.id, req.user.id, req.user.id, req.user.id);
    const conversations = [...marketplaceConversations, ...adminConversations]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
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