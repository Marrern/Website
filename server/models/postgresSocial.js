const db = require('../config/database');
const Favorite = require('./Favorite');
const Listing = require('./Listing');
const Message = require('./Message');
const Sale = require('./Sale');
const get = (sql, ...args) => db.prepare(sql).get(...args);
const all = (sql, ...args) => db.prepare(sql).all(...args);
const run = (sql, ...args) => db.prepare(sql).run(...args);
const fail = (message, status) => Object.assign(new Error(message), { status });
const num = (value) => Number(value || 0);
const { v4: uuidv4 } = require('uuid');

function registerPostgresSocial() {
  if (!db.isPostgres) return;

  Favorite.findByUser = async (userId) => {
    const rows = await all("SELECT l.*,u.name AS seller_name,u.location AS seller_location,u.is_verified AS seller_verified,c.name AS category_name,c.slug AS category_slug,parent.name AS parent_category_name,parent.slug AS parent_category_slug,f.created_at AS favorited_at FROM favorites f JOIN listings l ON l.id=f.listing_id JOIN users u ON u.id=l.seller_id LEFT JOIN categories c ON c.id=l.category_id LEFT JOIN categories parent ON parent.id=c.parent_id WHERE f.user_id=? AND l.status='active' AND COALESCE(u.is_suspended,0)=0 ORDER BY f.created_at DESC", userId);
    return rows.map(Listing.parseImages);
  };
  Favorite.add = async (userId, listingId) => run('INSERT INTO favorites(user_id,listing_id) VALUES(?,?) ON CONFLICT(user_id,listing_id) DO NOTHING', userId, listingId);
  Favorite.remove = (userId, listingId) => run('DELETE FROM favorites WHERE user_id=? AND listing_id=?', userId, listingId);
  Favorite.findUserIdsForListing = async (listingId) => (await all('SELECT user_id FROM favorites WHERE listing_id=?', listingId)).map((row) => row.user_id);

  Message.createConversation = async (listingId, buyerId, sellerId) => db.transaction(async () => {
    await run('INSERT INTO conversations(id,listing_id,buyer_id,seller_id) VALUES(?,?,?,?) ON CONFLICT(listing_id,buyer_id,seller_id) DO NOTHING', uuidv4(), listingId, buyerId, sellerId);
    return Message.findConversationByListing(listingId, buyerId, sellerId);
  });
  Message.findConversationByListing = (listingId, buyerId, sellerId) => get('SELECT c.id,c.listing_id,c.buyer_id,c.seller_id,c.created_at,l.title AS listing_title,l.images AS listing_images,buyer.name AS buyer_name,seller.name AS seller_name,buyer.avatar AS buyer_avatar,seller.avatar AS seller_avatar FROM conversations c JOIN listings l ON l.id=c.listing_id JOIN users buyer ON buyer.id=c.buyer_id JOIN users seller ON seller.id=c.seller_id WHERE c.listing_id=? AND c.buyer_id=? AND c.seller_id=?', listingId, buyerId, sellerId);
  Message.create = async (data) => {
    await run('INSERT INTO messages(id,listing_id,sender_id,receiver_id,content,attachment_url) VALUES(?,?,?,?,?,?)', data.id, data.listing_id, data.sender_id, data.receiver_id, data.content, data.attachment_url || null);
    return Message.findById(data.id);
  };
  Message.findById = (id) => get('SELECT m.*,u.name AS sender_name FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.id=?', id);
  Message.findConversation = (listingId, user1, user2, { page=1, limit=50 } = {}) => all('SELECT m.*,u.name AS sender_name FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.listing_id=? AND ((m.sender_id=? AND m.receiver_id=?) OR (m.sender_id=? AND m.receiver_id=?)) ORDER BY m.created_at ASC,m.id ASC LIMIT ? OFFSET ?', listingId, user1, user2, user2, user1, Number(limit), (Number(page)-1)*Number(limit));
  Message.findMessagesAfter = (listingId, user1, user2, afterMessageId, limit=100) => all(
    'SELECT m.*,u.name AS sender_name FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.listing_id=? AND ((m.sender_id=? AND m.receiver_id=?) OR (m.sender_id=? AND m.receiver_id=?)) AND m.created_at >= (SELECT cursor.created_at FROM messages cursor WHERE cursor.id=? AND cursor.listing_id=?) AND m.id <> ? ORDER BY m.created_at ASC,m.id ASC LIMIT ?',
    listingId, user1, user2, user2, user1, afterMessageId, listingId, afterMessageId, Number(limit)
  );
  Message.findConversationsByUser = (userId) => all("SELECT c.id,c.listing_id,c.buyer_id,c.seller_id,l.title AS listing_title,l.images AS listing_images,CASE WHEN c.buyer_id=? THEN c.seller_id ELSE c.buyer_id END AS other_user_id,CASE WHEN c.buyer_id=? THEN seller.name ELSE buyer.name END AS other_user_name,CASE WHEN c.buyer_id=? THEN seller.avatar ELSE buyer.avatar END AS other_user_avatar,COALESCE(latest.created_at,c.created_at) AS created_at,latest.content AS last_message,(SELECT COUNT(*) FROM messages unread WHERE unread.listing_id=c.listing_id AND unread.sender_id=CASE WHEN c.buyer_id=? THEN c.seller_id ELSE c.buyer_id END AND unread.receiver_id=? AND unread.is_read=0) AS unread_count,presence.last_seen AS other_user_last_seen FROM conversations c JOIN listings l ON l.id=c.listing_id JOIN users buyer ON buyer.id=c.buyer_id JOIN users seller ON seller.id=c.seller_id LEFT JOIN message_presence presence ON presence.user_id=CASE WHEN c.buyer_id=? THEN c.seller_id ELSE c.buyer_id END LEFT JOIN LATERAL (SELECT m.id,m.created_at,m.content FROM messages m WHERE m.listing_id=c.listing_id AND ((m.sender_id=c.buyer_id AND m.receiver_id=c.seller_id) OR (m.sender_id=c.seller_id AND m.receiver_id=c.buyer_id)) ORDER BY m.created_at DESC,m.id DESC LIMIT 1) latest ON TRUE WHERE c.buyer_id=? OR c.seller_id=? ORDER BY COALESCE(latest.created_at,c.created_at) DESC,COALESCE(latest.id,c.id) DESC", userId,userId,userId,userId,userId,userId,userId,userId);
  Message.markAsRead = (messageId, userId) => run('UPDATE messages SET is_read=1 WHERE id=? AND receiver_id=?', messageId, userId);
  Message.unreadCount = async (userId) => num((await get('SELECT COUNT(*) AS count FROM messages WHERE receiver_id=? AND is_read=0', userId))?.count);

  Sale.conversationState = async (listingId,buyerId,sellerId) => {
    // These reads are independent; run them together to reduce message-panel latency.
    const [listing, offers, sale, open] = await Promise.all([
      get('SELECT status FROM listings WHERE id=?', listingId),
      all('SELECT id,listing_id,buyer_id,seller_id,amount,status,created_at,created_by FROM offers WHERE listing_id=? AND buyer_id=? AND seller_id=? ORDER BY created_at ASC,id ASC', listingId,buyerId,sellerId),
      get('SELECT s.*,o.amount AS offer_amount FROM sales s JOIN offers o ON o.id=s.offer_id WHERE s.listing_id=? AND s.buyer_id=? AND s.seller_id=? ORDER BY s.created_at DESC,s.id DESC LIMIT 1', listingId,buyerId,sellerId),
      get("SELECT id FROM sales WHERE listing_id=? AND status='awaiting_confirmation' LIMIT 1", listingId),
    ]);
    const reviews = sale ? await all('SELECT id,sale_id,reviewer_id,reviewee_id,rating,comment,created_at FROM reviews WHERE sale_id=? ORDER BY created_at ASC,id ASC', sale.id) : [];
    return { listing_status: listing?.status || null, purchase_in_progress: !!open, offers, sale: sale || null, reviews };
  };
  Sale.createOffer = ({ listingId,buyerId,sellerId,amount }) => db.transaction(async () => {
    const listing = await get('SELECT seller_id,status FROM listings WHERE id=? FOR UPDATE', listingId);
    if (!listing) throw fail('Listing not found',404);
    if (listing.seller_id !== sellerId || listing.seller_id === buyerId) throw fail('Invalid conversation participants',403);
    if (listing.status !== 'active') throw fail('This listing is no longer available',409);
    const conversation = await get('SELECT id FROM conversations WHERE listing_id=? AND buyer_id=? AND seller_id=?',listingId,buyerId,sellerId);
    if (!conversation) throw fail('Conversation not found',404);
    const open = await get("SELECT id FROM sales WHERE listing_id=? AND status='awaiting_confirmation'",listingId);
    if (open) throw fail('A purchase is already in progress for this listing',409);
    const pending = await get("SELECT id FROM offers WHERE listing_id=? AND buyer_id=? AND seller_id=? AND status='pending'",listingId,buyerId,sellerId);
    if (pending) throw fail('You already have an offer waiting for a response',409);
    const id = uuidv4();
    await run('INSERT INTO offers(id,listing_id,buyer_id,seller_id,amount,created_by) VALUES(?,?,?,?,?,?)',id,listingId,buyerId,sellerId,amount,buyerId);
    return get('SELECT * FROM offers WHERE id=?',id);
  });
  Sale.withdrawOffer = (offerId,buyerId) => db.transaction(async () => {
    const offer = await get('SELECT * FROM offers WHERE id=? FOR UPDATE',offerId);
    if (!offer) throw fail('Offer not found',404);
    if (offer.buyer_id !== buyerId || (offer.created_by || offer.buyer_id) !== buyerId) {
      throw fail('Only the buyer can withdraw their own offer',403);
    }
    if (offer.status !== 'pending') throw fail('Only pending offers can be withdrawn',409);
    const openSale = await get("SELECT id FROM sales WHERE offer_id=? AND status='awaiting_confirmation'",offerId);
    if (openSale) throw fail('This offer is already part of a purchase',409);
    await run("DELETE FROM offers WHERE id=? AND status='pending'",offerId);
    return { withdrawn: true, offer_id: offerId };
  });
  Sale.respondToOffer = (offerId,userId,action) => db.transaction(async () => {
    const offer = await get('SELECT * FROM offers WHERE id=? FOR UPDATE',offerId);
    if (!offer) throw fail('Offer not found',404);
    const creatorId = offer.created_by || offer.buyer_id;
    const recipientId = creatorId === offer.buyer_id ? offer.seller_id : offer.buyer_id;
    if (recipientId !== userId) throw fail('Only the recipient can respond to this offer',403);
    if (offer.status !== 'pending') throw fail('This offer is no longer pending',409);
    if (action === 'decline') {
      await run("UPDATE offers SET status='declined',updated_at=CURRENT_TIMESTAMP WHERE id=?",offerId);
      return { offer: await get('SELECT * FROM offers WHERE id=?',offerId), sale: null };
    }
    const listing = await get('SELECT status FROM listings WHERE id=? FOR UPDATE',offer.listing_id);
    if (listing?.status !== 'active') throw fail('This listing is no longer available',409);
    const open = await get("SELECT id FROM sales WHERE listing_id=? AND status='awaiting_confirmation'",offer.listing_id);
    if (open) throw fail('A purchase is already in progress for this listing',409);
    const saleId = uuidv4();
    await run("UPDATE offers SET status='accepted',updated_at=CURRENT_TIMESTAMP WHERE id=?",offerId);
    await run('INSERT INTO sales(id,offer_id,listing_id,buyer_id,seller_id) VALUES(?,?,?,?,?)',saleId,offer.id,offer.listing_id,offer.buyer_id,offer.seller_id);
    await run("UPDATE listings SET status='reserved',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='active'",offer.listing_id);
    return { offer: await get('SELECT * FROM offers WHERE id=?',offerId), sale: await get('SELECT * FROM sales WHERE id=?',saleId) };
  });
  Sale.cancelPurchase = (saleId,userId,reason,details='') => db.transaction(async () => {
    const buyerReasons = ['seller_no_show','seller_cancelled','item_unavailable','item_damaged','handover_payment_issue','other'];
    const sellerReasons = ['buyer_no_show','buyer_cancelled','handover_payment_issue','other'];
    if (!buyerReasons.includes(reason) && !sellerReasons.includes(reason)) throw fail('Choose a valid cancellation reason',400);
    if (typeof details !== 'string' || details.trim().length > 500) throw fail('Cancellation details must be 500 characters or fewer',400);
    const sale = await get('SELECT * FROM sales WHERE id=? FOR UPDATE',saleId);
    if (!sale) throw fail('Sale not found',404);
    if (userId !== sale.buyer_id && userId !== sale.seller_id) throw fail('You are not part of this sale',403);
    const permittedReasons = userId === sale.buyer_id ? buyerReasons : sellerReasons;
    if (!permittedReasons.includes(reason)) throw fail('This cancellation reason is not available to your role',403);
    if (reason === 'other' && (!details || !details.trim())) throw fail('Please explain the cancellation reason',400);
    if (sale.status !== 'awaiting_confirmation') throw fail('Only purchases awaiting confirmation can be cancelled',409);
    await run("UPDATE sales SET status='cancelled',cancelled_by=?,cancelled_at=CURRENT_TIMESTAMP,cancellation_reason=?,cancellation_details=? WHERE id=? AND status='awaiting_confirmation'",userId,reason,details.trim(),saleId);
    await run("UPDATE listings SET status='active',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='reserved'",sale.listing_id);
    const recipientId = userId === sale.buyer_id ? sale.seller_id : sale.buyer_id;
    await run("INSERT INTO user_notifications(id,user_id,type,actor_id,target_type,target_id,data) VALUES(?,?,?,?,?,?,?)",
      uuidv4(),recipientId,'sale_cancelled',userId,'listing',sale.listing_id,
      JSON.stringify({sale_id:saleId,reason,details:details.trim()}));
    return get('SELECT * FROM sales WHERE id=?',saleId);
  });
  Sale.confirmPurchase = (saleId,userId) => db.transaction(async () => {
    const sale = await get('SELECT * FROM sales WHERE id=? FOR UPDATE',saleId);
    if (!sale) throw fail('Sale not found',404);
    if (userId !== sale.buyer_id && userId !== sale.seller_id) throw fail('You are not part of this sale',403);
    if (sale.status === 'completed') return sale;
    const column = userId === sale.buyer_id ? 'buyer_confirmed_at' : 'seller_confirmed_at';
    await run('UPDATE sales SET '+column+'=COALESCE('+column+',CURRENT_TIMESTAMP) WHERE id=? AND status=\'awaiting_confirmation\'',saleId);
    const updated = await get('SELECT * FROM sales WHERE id=?',saleId);
    if (updated.buyer_confirmed_at && updated.seller_confirmed_at) {
      await run("UPDATE sales SET status='completed',completed_at=CURRENT_TIMESTAMP WHERE id=? AND status='awaiting_confirmation'",saleId);
      await run("UPDATE listings SET status='sold',updated_at=CURRENT_TIMESTAMP WHERE id=?",sale.listing_id);
      await run("UPDATE offers SET status='declined',updated_at=CURRENT_TIMESTAMP WHERE listing_id=? AND status='pending'",sale.listing_id);
    }
    return get('SELECT * FROM sales WHERE id=?',saleId);
  });
  Sale.createReview = ({ saleId,reviewerId,rating,comment }) => db.transaction(async () => {
    if (!Number.isInteger(rating) || rating<1 || rating>5) throw fail('Rating must be a whole number from 1 to 5',400);
    if (typeof comment !== 'string' || comment.trim().length>1000) throw fail('Review comments must be 1000 characters or fewer',400);
    const sale = await get('SELECT * FROM sales WHERE id=? FOR UPDATE',saleId);
    if (!sale) throw fail('Sale not found',404);
    if (sale.status !== 'completed') throw fail('Reviews are available after both people confirm the purchase',409);
    const revieweeId = reviewerId===sale.seller_id ? sale.buyer_id : reviewerId===sale.buyer_id ? sale.seller_id : null;
    if (!revieweeId) throw fail('You are not part of this sale',403);
    const existing = await get('SELECT id FROM reviews WHERE sale_id=? AND reviewer_id=?',saleId,reviewerId);
    if (existing) throw fail('You have already reviewed this sale',409);
    if (reviewerId===sale.buyer_id) {
      const sellerReview = await get('SELECT id FROM reviews WHERE sale_id=? AND reviewer_id=?',saleId,sale.seller_id);
      if (!sellerReview) throw fail('The seller must publish their review first',409);
    }
    const id = uuidv4();
    await run('INSERT INTO reviews(id,sale_id,reviewer_id,reviewee_id,rating,comment) VALUES(?,?,?,?,?,?)',id,saleId,reviewerId,revieweeId,rating,comment);
    return get('SELECT r.*,u.name AS reviewer_name,u.avatar AS reviewer_avatar FROM reviews r JOIN users u ON u.id=r.reviewer_id WHERE r.id=?',id);
  });
  Sale.getReviewsForUser = async (userId,limit=50) => {
    const summary = await get('SELECT COUNT(*) AS count,AVG(rating) AS average FROM reviews WHERE reviewee_id=?',userId);
    const reviews = await all('SELECT r.id,r.rating,r.comment,r.created_at,u.id AS reviewer_id,u.name AS reviewer_name,u.avatar AS reviewer_avatar,l.id AS listing_id,l.title AS listing_title FROM reviews r JOIN users u ON u.id=r.reviewer_id JOIN sales s ON s.id=r.sale_id JOIN listings l ON l.id=s.listing_id WHERE r.reviewee_id=? ORDER BY r.created_at DESC,r.id DESC LIMIT ?',userId,limit);
    return { average: summary.average===null ? null : Number(Number(summary.average).toFixed(1)), count:num(summary.count), reviews };
  };
}

module.exports = registerPostgresSocial;
