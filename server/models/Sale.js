const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');
const eventTimestamp = () => new Date().toISOString();

class Sale {
  static createTables() {
    db.sync.prepare(`
      CREATE TABLE IF NOT EXISTS offers (
        id TEXT PRIMARY KEY,
        listing_id TEXT NOT NULL,
        buyer_id TEXT NOT NULL,
        seller_id TEXT NOT NULL,
        amount REAL NOT NULL CHECK (amount > 0),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (listing_id) REFERENCES listings(id),
        FOREIGN KEY (buyer_id) REFERENCES users(id),
        FOREIGN KEY (seller_id) REFERENCES users(id)
      )
    `).run();
    try { db.sync.prepare("ALTER TABLE offers ADD COLUMN created_by TEXT").run(); } catch (error) {
      if (!/duplicate column/i.test(error.message)) throw error;
    }
    try { db.sync.prepare("ALTER TABLE offers ADD COLUMN withdrawn_at DATETIME").run(); } catch (error) {
      if (!/duplicate column/i.test(error.message)) throw error;
    }
    db.sync.prepare("UPDATE offers SET created_by = buyer_id WHERE created_by IS NULL").run();
    db.sync.prepare(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_offers_one_pending_per_conversation
      ON offers (listing_id, buyer_id, seller_id)
      WHERE status = 'pending'
    `).run();
    db.sync.prepare(`
      CREATE TABLE IF NOT EXISTS sales (
        id TEXT PRIMARY KEY,
        offer_id TEXT NOT NULL UNIQUE,
        listing_id TEXT NOT NULL,
        buyer_id TEXT NOT NULL,
        seller_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'awaiting_confirmation'
          CHECK (status IN ('awaiting_confirmation', 'completed', 'cancelled')),
        buyer_confirmed_at DATETIME,
        seller_confirmed_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        completed_at DATETIME,
        cancelled_by TEXT,
        cancelled_at DATETIME,
        cancellation_reason TEXT,
        cancellation_details TEXT,
        FOREIGN KEY (offer_id) REFERENCES offers(id),
        FOREIGN KEY (listing_id) REFERENCES listings(id),
        FOREIGN KEY (buyer_id) REFERENCES users(id),
        FOREIGN KEY (seller_id) REFERENCES users(id)
      )
    `).run();
    db.sync.prepare(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_one_open_sale_per_listing
      ON sales (listing_id)
      WHERE status = 'awaiting_confirmation'
    `).run();
    db.sync.prepare(`
      CREATE TABLE IF NOT EXISTS reviews (
        id TEXT PRIMARY KEY,
        sale_id TEXT NOT NULL,
        reviewer_id TEXT NOT NULL,
        reviewee_id TEXT NOT NULL,
        rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
        comment TEXT NOT NULL DEFAULT '',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (sale_id, reviewer_id),
        FOREIGN KEY (sale_id) REFERENCES sales(id),
        FOREIGN KEY (reviewer_id) REFERENCES users(id),
        FOREIGN KEY (reviewee_id) REFERENCES users(id)
      )
    `).run();
    db.sync.prepare('CREATE INDEX IF NOT EXISTS idx_reviews_reviewee_created ON reviews (reviewee_id, created_at DESC)').run();
  }

  static conversationState(listingId, buyerId, sellerId) {
    const listing = db.sync.prepare('SELECT status FROM listings WHERE id = ?').get(listingId);
    const offers = db.sync.prepare(`
      SELECT id, listing_id, buyer_id, seller_id, amount, status, created_at, updated_at, created_by, withdrawn_at
      FROM offers
      WHERE listing_id = ? AND buyer_id = ? AND seller_id = ?
      ORDER BY created_at ASC, rowid ASC
    `).all(listingId, buyerId, sellerId);
    const sale = db.sync.prepare(`
      SELECT s.*, o.amount AS offer_amount
      FROM sales s
      JOIN offers o ON o.id = s.offer_id
      WHERE s.listing_id = ? AND s.buyer_id = ? AND s.seller_id = ?
      ORDER BY s.created_at DESC, s.rowid DESC
      LIMIT 1
    `).get(listingId, buyerId, sellerId);
    const purchaseInProgress = Boolean(db.sync.prepare(`
      SELECT id FROM sales WHERE listing_id = ? AND status = 'awaiting_confirmation'
    `).get(listingId));
    const reviews = sale
      ? db.sync.prepare('SELECT id, sale_id, reviewer_id, reviewee_id, rating, comment, created_at FROM reviews WHERE sale_id = ?').all(sale.id)
      : [];
    return {
      listing_status: listing?.status || null,
      purchase_in_progress: purchaseInProgress,
      offers,
      sale: sale || null,
      reviews,
    };
  }

  static createOffer({ listingId, buyerId, sellerId, amount, createdBy = buyerId }) {
    if (createdBy !== buyerId && createdBy !== sellerId) {
      throw Object.assign(new Error('Invalid offer creator'), { status: 403 });
    }
    const create = db.sync.transaction(() => {
      const listing = db.sync.prepare('SELECT seller_id, status FROM listings WHERE id = ?').get(listingId);
      if (!listing) throw Object.assign(new Error('Listing not found'), { status: 404 });
      if (listing.seller_id !== sellerId || listing.seller_id === buyerId) {
        throw Object.assign(new Error('Invalid conversation participants'), { status: 403 });
      }
      if (listing.status !== 'active') {
        throw Object.assign(new Error('This listing is no longer available'), { status: 409 });
      }
      const conversation = db.sync.prepare(`
        SELECT id FROM conversations
        WHERE listing_id = ? AND buyer_id = ? AND seller_id = ?
      `).get(listingId, buyerId, sellerId);
      if (!conversation) throw Object.assign(new Error('Conversation not found'), { status: 404 });
      const openSale = db.sync.prepare(`
        SELECT id FROM sales WHERE listing_id = ? AND status = 'awaiting_confirmation'
      `).get(listingId);
      if (openSale) throw Object.assign(new Error('A purchase is already in progress for this listing'), { status: 409 });
      const pendingOffer = db.sync.prepare(`
        SELECT id FROM offers WHERE listing_id = ? AND buyer_id = ? AND seller_id = ? AND status = 'pending'
      `).get(listingId, buyerId, sellerId);
      if (pendingOffer) throw Object.assign(new Error('You already have an offer waiting for a response'), { status: 409 });

      const id = uuidv4();
      db.sync.prepare(`
        INSERT INTO offers (id, listing_id, buyer_id, seller_id, amount, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, listingId, buyerId, sellerId, amount, createdBy, eventTimestamp(), eventTimestamp());
      return db.sync.prepare('SELECT * FROM offers WHERE id = ?').get(id);
    });
    return create();
  }

  static counterOffer(offerId, sellerId, amount) {
    if (!db.isPostgres) {
      const counter = db.sync.transaction(() => {
        const offer = db.sync.prepare('SELECT * FROM offers WHERE id = ?').get(offerId);
        if (!offer) throw Object.assign(new Error('Offer not found'), { status: 404 });
        if (offer.seller_id !== sellerId || (offer.created_by || offer.buyer_id) !== offer.buyer_id) {
          throw Object.assign(new Error('Only the seller can counter a buyer offer'), { status: 403 });
        }
        if (offer.status !== 'pending') throw Object.assign(new Error('This offer is no longer pending'), { status: 409 });
        const listing = db.sync.prepare('SELECT status, title FROM listings WHERE id = ?').get(offer.listing_id);
        if (listing?.status !== 'active') throw Object.assign(new Error('This listing is no longer available'), { status: 409 });

        db.sync.prepare("UPDATE offers SET status = 'declined', updated_at = ? WHERE id = ?").run(eventTimestamp(), offerId);
        const id = uuidv4();
        db.sync.prepare(`INSERT INTO offers (id, listing_id, buyer_id, seller_id, amount, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, offer.listing_id, offer.buyer_id, offer.seller_id, amount, sellerId, eventTimestamp(), eventTimestamp());
        db.sync.prepare(`INSERT INTO user_notifications
          (id, user_id, type, actor_id, target_type, target_id, data)
          VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
          uuidv4(), offer.buyer_id, 'offer', sellerId, 'listing', offer.listing_id,
          JSON.stringify({ listing_title: listing.title || 'Listing', amount, counter_offer: true })
        );
        return db.sync.prepare('SELECT * FROM offers WHERE id = ?').get(id);
      });
      return Promise.resolve(counter());
    }

    return db.transaction(async (tx) => {
      const offer = await tx.prepare('SELECT * FROM offers WHERE id = ? FOR UPDATE').get(offerId);
      if (!offer) throw Object.assign(new Error('Offer not found'), { status: 404 });
      if (offer.seller_id !== sellerId || (offer.created_by || offer.buyer_id) !== offer.buyer_id) {
        throw Object.assign(new Error('Only the seller can counter a buyer offer'), { status: 403 });
      }
      if (offer.status !== 'pending') throw Object.assign(new Error('This offer is no longer pending'), { status: 409 });
      const listing = await tx.prepare('SELECT status, title FROM listings WHERE id = ?').get(offer.listing_id);
      if (listing?.status !== 'active') throw Object.assign(new Error('This listing is no longer available'), { status: 409 });

      await tx.prepare("UPDATE offers SET status = 'declined', updated_at = ? WHERE id = ?").run(eventTimestamp(), offerId);
      const id = uuidv4();
      await tx.prepare(`INSERT INTO offers (id, listing_id, buyer_id, seller_id, amount, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, offer.listing_id, offer.buyer_id, offer.seller_id, amount, sellerId, eventTimestamp(), eventTimestamp());
      await tx.prepare(`INSERT INTO user_notifications
        (id, user_id, type, actor_id, target_type, target_id, data)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
        uuidv4(), offer.buyer_id, 'offer', sellerId, 'listing', offer.listing_id,
        JSON.stringify({ listing_title: listing.title || 'Listing', amount, counter_offer: true })
      );
      return tx.prepare('SELECT * FROM offers WHERE id = ?').get(id);
    });
  }

  static withdrawOffer(offerId, buyerId) {
    const withdraw = db.sync.transaction(() => {
      const offer = db.sync.prepare('SELECT * FROM offers WHERE id = ?').get(offerId);
      if (!offer) throw Object.assign(new Error('Offer not found'), { status: 404 });
      if ((offer.created_by || offer.buyer_id) !== buyerId) throw Object.assign(new Error('Only the person who created this offer can withdraw it'), { status: 403 });
      if (offer.status !== 'pending') throw Object.assign(new Error('Only pending offers can be withdrawn'), { status: 409 });
      const openSale = db.sync.prepare("SELECT id FROM sales WHERE offer_id = ? AND status = 'awaiting_confirmation'").get(offerId);
      if (openSale) throw Object.assign(new Error('This offer is already part of a purchase'), { status: 409 });
      const withdrawnAt = eventTimestamp();
      db.sync.prepare("UPDATE offers SET status = 'declined', withdrawn_at = ?, updated_at = ? WHERE id = ? AND status = 'pending'")
        .run(withdrawnAt, withdrawnAt, offerId);
      return { withdrawn: true, offer_id: offerId, withdrawn_at: withdrawnAt };
    });
    return withdraw();
  }

  static respondToOffer(offerId, userId, action) {
    const respond = db.sync.transaction(() => {
      const offer = db.sync.prepare('SELECT * FROM offers WHERE id = ?').get(offerId);
      if (!offer) throw Object.assign(new Error('Offer not found'), { status: 404 });
      const creatorId = offer.created_by || offer.buyer_id;
      const recipientId = creatorId === offer.buyer_id ? offer.seller_id : offer.buyer_id;
      if (recipientId !== userId) throw Object.assign(new Error('Only the recipient can respond to this offer'), { status: 403 });
      if (offer.status !== 'pending') throw Object.assign(new Error('This offer is no longer pending'), { status: 409 });

      if (action === 'decline') {
        db.sync.prepare("UPDATE offers SET status = 'declined', updated_at = ? WHERE id = ?").run(eventTimestamp(), offerId);
        return { offer: db.sync.prepare('SELECT * FROM offers WHERE id = ?').get(offerId), sale: null };
      }

      const listing = db.sync.prepare('SELECT status FROM listings WHERE id = ?').get(offer.listing_id);
      if (listing?.status !== 'active') {
        throw Object.assign(new Error('This listing is no longer available'), { status: 409 });
      }
      const openSale = db.sync.prepare(`
        SELECT id FROM sales WHERE listing_id = ? AND status = 'awaiting_confirmation'
      `).get(offer.listing_id);
      if (openSale) throw Object.assign(new Error('A purchase is already in progress for this listing'), { status: 409 });

      const saleId = uuidv4();
      db.sync.prepare("UPDATE offers SET status = 'accepted', updated_at = ? WHERE id = ?").run(eventTimestamp(), offerId);
      db.sync.prepare(`
        INSERT INTO sales (id, offer_id, listing_id, buyer_id, seller_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(saleId, offer.id, offer.listing_id, offer.buyer_id, offer.seller_id, eventTimestamp());
      // Reserve immediately when the recipient accepts. The transaction ensures
      // the offer, sale, and listing state cannot get out of sync.
      db.sync.prepare("UPDATE listings SET status = 'reserved', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'active'")
        .run(offer.listing_id);
      return {
        offer: db.sync.prepare('SELECT * FROM offers WHERE id = ?').get(offerId),
        sale: db.sync.prepare('SELECT * FROM sales WHERE id = ?').get(saleId),
      };
    });
    return respond();
  }

  static cancelPurchase(saleId, userId, reason, details = '') {
    const cancel = db.sync.transaction(() => {
      const buyerReasons = ['seller_no_show', 'seller_cancelled', 'item_unavailable', 'item_damaged', 'handover_payment_issue', 'other'];
      const sellerReasons = ['buyer_no_show', 'buyer_cancelled', 'handover_payment_issue', 'other'];
      if (!buyerReasons.includes(reason) && !sellerReasons.includes(reason)) throw Object.assign(new Error('Choose a valid cancellation reason'), { status: 400 });
      if (typeof details !== 'string' || details.trim().length > 500) throw Object.assign(new Error('Cancellation details must be 500 characters or fewer'), { status: 400 });
      const sale = db.sync.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
      if (!sale) throw Object.assign(new Error('Sale not found'), { status: 404 });
      if (userId !== sale.buyer_id && userId !== sale.seller_id) throw Object.assign(new Error('You are not part of this sale'), { status: 403 });
      const permittedReasons = userId === sale.buyer_id ? buyerReasons : sellerReasons;
      if (!permittedReasons.includes(reason)) throw Object.assign(new Error('This cancellation reason is not available to your role'), { status: 403 });
      if (reason === 'other' && (!details || !details.trim())) throw Object.assign(new Error('Please explain the cancellation reason'), { status: 400 });
      if (sale.status !== 'awaiting_confirmation') throw Object.assign(new Error('Only purchases awaiting confirmation can be cancelled'), { status: 409 });
      db.sync.prepare("UPDATE sales SET status='cancelled',cancelled_by=?,cancelled_at=?,cancellation_reason=?,cancellation_details=? WHERE id=? AND status='awaiting_confirmation'").run(userId, eventTimestamp(), reason, details.trim(), saleId);
      db.sync.prepare("UPDATE listings SET status='active',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='reserved'").run(sale.listing_id);
      const recipientId = userId === sale.buyer_id ? sale.seller_id : sale.buyer_id;
      db.sync.prepare("INSERT INTO user_notifications(id,user_id,type,actor_id,target_type,target_id,data) VALUES(?,?,?,?,?,?,?)")
        .run(uuidv4(), recipientId, 'sale_cancelled', userId, 'listing', sale.listing_id, JSON.stringify({ sale_id: saleId, reason, details: details.trim() }));
      return db.sync.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
    });
    return cancel();
  }

  static confirmPurchase(saleId, userId) {
    const confirm = db.sync.transaction(() => {
      const sale = db.sync.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
      if (!sale) throw Object.assign(new Error('Sale not found'), { status: 404 });
      if (userId !== sale.buyer_id && userId !== sale.seller_id) {
        throw Object.assign(new Error('You are not part of this sale'), { status: 403 });
      }
      if (sale.status === 'completed') return sale;

      const confirmationColumn = userId === sale.buyer_id ? 'buyer_confirmed_at' : 'seller_confirmed_at';
      db.sync.prepare(`
        UPDATE sales SET ${confirmationColumn} = COALESCE(${confirmationColumn}, ?)
        WHERE id = ? AND status = 'awaiting_confirmation'
      `).run(eventTimestamp(), saleId);

      const updatedSale = db.sync.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
      if (updatedSale.buyer_confirmed_at && updatedSale.seller_confirmed_at) {
        db.sync.prepare(`
          UPDATE sales SET status = 'completed', completed_at = ?
          WHERE id = ? AND status = 'awaiting_confirmation'
        `).run(eventTimestamp(), saleId);
        db.sync.prepare("UPDATE listings SET status = 'sold', sold_at = COALESCE(sold_at, CURRENT_TIMESTAMP), updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(sale.listing_id);
        db.sync.prepare(`
          UPDATE offers SET status = 'declined', updated_at = CURRENT_TIMESTAMP
          WHERE listing_id = ? AND status = 'pending'
        `).run(sale.listing_id);
      }
      return db.sync.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
    });
    return confirm();
  }

  static createReview({ saleId, reviewerId, rating, comment }) {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw Object.assign(new Error('Rating must be a whole number from 1 to 5'), { status: 400 });
    }
    if (typeof comment !== 'string' || comment.trim().length > 1000) {
      throw Object.assign(new Error('Review comments must be 1000 characters or fewer'), { status: 400 });
    }

    const publish = db.sync.transaction(() => {
      const sale = db.sync.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
      if (!sale) throw Object.assign(new Error('Sale not found'), { status: 404 });
      if (sale.status !== 'completed') {
        throw Object.assign(new Error('Reviews are available after both people confirm the purchase'), { status: 409 });
      }
      const revieweeId = reviewerId === sale.seller_id
        ? sale.buyer_id
        : reviewerId === sale.buyer_id
          ? sale.seller_id
          : null;
      if (!revieweeId) throw Object.assign(new Error('You are not part of this sale'), { status: 403 });
      const existing = db.sync.prepare('SELECT id FROM reviews WHERE sale_id = ? AND reviewer_id = ?').get(saleId, reviewerId);
      if (existing) throw Object.assign(new Error('You have already reviewed this sale'), { status: 409 });
      if (reviewerId === sale.buyer_id) {
        const sellerReview = db.sync.prepare(`
          SELECT id FROM reviews WHERE sale_id = ? AND reviewer_id = ?
        `).get(saleId, sale.seller_id);
        if (!sellerReview) {
          throw Object.assign(new Error('The seller must publish their review first'), { status: 409 });
        }
      }

      const id = uuidv4();
      db.sync.prepare(`
        INSERT INTO reviews (id, sale_id, reviewer_id, reviewee_id, rating, comment)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(id, saleId, reviewerId, revieweeId, rating, comment);
      return db.sync.prepare(`
        SELECT r.*, u.name AS reviewer_name, u.avatar AS reviewer_avatar
        FROM reviews r
        JOIN users u ON u.id = r.reviewer_id
        WHERE r.id = ?
      `).get(id);
    });
    return publish();
  }

  static async getReviewsForUser(userId, limit = 5) {
    const summary = await db.prepare(`
      SELECT COUNT(*) AS count, AVG(rating) AS average
      FROM reviews
      WHERE reviewee_id = ?
    `).get(userId);
    const reviews = await db.prepare(`
      SELECT r.id, r.rating, r.comment, r.created_at,
             u.id AS reviewer_id, u.name AS reviewer_name, u.avatar AS reviewer_avatar,
             l.id AS listing_id, l.title AS listing_title
      FROM reviews r
      JOIN users u ON u.id = r.reviewer_id
      JOIN sales s ON s.id = r.sale_id
      JOIN listings l ON l.id = s.listing_id
      WHERE r.reviewee_id = ?
      ORDER BY r.created_at DESC, r.id DESC
      LIMIT ?
    `).all(userId, limit);
    return {
      average: summary.average === null ? null : Number(Number(summary.average).toFixed(1)),
      count: Number(summary.count || 0),
      reviews,
    };
  }
}

module.exports = Sale;
