const db = require('../config/database');
const EmailVerification = require('./EmailVerification');
const PhoneVerificationRateLimit = require('./PhoneVerificationRateLimit');
const SavedSearch = require('./SavedSearch');
const ListingReport = require('./ListingReport');
const ModerationAction = require('./ModerationAction');
const AdminNotification = require('./AdminNotification');
const UserNotification = require('./UserNotification');
const AuditLog = require('./AuditLog');
const User = require('./User');
const Category = require('./Category');
const Listing = require('./Listing');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const get = (sql, ...args) => db.prepare(sql).get(...args);
const all = (sql, ...args) => db.prepare(sql).all(...args);
const run = (sql, ...args) => db.prepare(sql).run(...args);
const safeJson = (value, fallback={}) => {
  if (value && typeof value === 'object') return value;
  try { return value ? JSON.parse(value) : fallback; } catch { return fallback; }
};

function registerPostgresAccount() {
  if (!db.isPostgres) return;

  EmailVerification.createForUser = async (userId) => {
    const token = crypto.randomBytes(32).toString('hex');
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    const now = Math.floor(Date.now()/1000);
    await run('DELETE FROM email_verification_tokens WHERE user_id=?',userId);
    await run('INSERT INTO email_verification_tokens(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)',hash,userId,now+3600,now);
    return token;
  };
  EmailVerification.verifyAndGetUserId = async (token) => db.transaction(async () => {
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    const now = Math.floor(Date.now()/1000);
    const record = await get('SELECT user_id FROM email_verification_tokens WHERE token_hash=? AND expires_at>? FOR UPDATE',hash,now);
    if (!record) return null;
    await run('UPDATE users SET email_verified=1,updated_at=CURRENT_TIMESTAMP WHERE id=?',record.user_id);
    await run('DELETE FROM email_verification_tokens WHERE user_id=?',record.user_id);
    return record.user_id;
  });
  EmailVerification.verify = async (token) => Boolean(await EmailVerification.verifyAndGetUserId(token));

  PhoneVerificationRateLimit.secondsUntilNextRequest = async (userId) => {
    const record = await get('SELECT sent_at FROM phone_verification_rate_limits WHERE user_id=?',userId);
    return record ? Math.max(0,Number(record.sent_at)+60-Math.floor(Date.now()/1000)) : 0;
  };
  PhoneVerificationRateLimit.recordSent = (userId) => run('INSERT INTO phone_verification_rate_limits(user_id,sent_at) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET sent_at=EXCLUDED.sent_at',userId,Math.floor(Date.now()/1000));

  SavedSearch.findByUser = async (userId) => (await all('SELECT id,name,filters,created_at FROM saved_searches WHERE user_id=? ORDER BY created_at DESC',userId))
    .map((item) => ({...item,filters:safeJson(item.filters)}));
  SavedSearch.findById = async (id,userId) => {
    const item = await get('SELECT id,name,filters,created_at FROM saved_searches WHERE id=? AND user_id=?',id,userId);
    return item ? {...item,filters:safeJson(item.filters)} : null;
  };
  SavedSearch.create = async (userId,name,filters) => {
    const id = uuidv4();
    await run('INSERT INTO saved_searches(id,user_id,name,filters) VALUES(?,?,?,?)',id,userId,name,JSON.stringify(filters));
    return SavedSearch.findById(id,userId);
  };
  SavedSearch.remove = (id,userId) => run('DELETE FROM saved_searches WHERE id=? AND user_id=?',id,userId);
  SavedSearch.findMatchingListing = async (listing) => {
    const saved = await all('SELECT id,user_id,name,filters FROM saved_searches');
    const matches=[];
    for (const item of saved) {
      if (item.user_id===listing.seller_id) continue;
      const filters=safeJson(item.filters);
      const query=String(filters.q || '').trim().toLowerCase();
      if (query && !(String(listing.title||'')+' '+String(listing.description||'')).toLowerCase().includes(query)) continue;
      const categoryKey=filters.subcategory || filters.category;
      if (categoryKey) {
        const category=await Category.findById(categoryKey) || await Category.findBySlug(categoryKey);
        if (!category) continue;
        const accepted=category.parent_id ? [category.id] : [category.id,...(await Category.findSubcategories(category.id)).map((sub)=>sub.id)];
        if (!accepted.includes(listing.category_id)) continue;
      }
      if (filters.minPrice !== undefined && (listing.price===null || listing.price < Number(filters.minPrice))) continue;
      if (filters.maxPrice !== undefined && (listing.price===null || listing.price > Number(filters.maxPrice))) continue;
      if (filters.island) {
        const gozo=String(listing.location||'').toLowerCase().includes('gozo') ||
          (listing.location_latitude>=36.0 && listing.location_latitude<=36.12 && listing.location_longitude>=14.14 && listing.location_longitude<=14.32);
        if ((filters.island==='gozo')!==gozo) continue;
      }
      if (filters.location && !filters.radius && !String(listing.location||'').toLowerCase().includes(String(filters.location).toLowerCase())) continue;
      if (filters.radius) {
        const center = filters.latitude && filters.longitude ? {latitude:Number(filters.latitude),longitude:Number(filters.longitude)} : Listing.resolveLocalityCoordinates(filters.location);
        const point = listing.location_latitude!=null && listing.location_longitude!=null ? {latitude:listing.location_latitude,longitude:listing.location_longitude} : Listing.resolveLocalityCoordinates(listing.location);
        if (!center || !point) continue;
        const rad=(d)=>d*Math.PI/180, dLat=rad(point.latitude-center.latitude),dLon=rad(point.longitude-center.longitude);
        const a=Math.sin(dLat/2)**2+Math.cos(rad(center.latitude))*Math.cos(rad(point.latitude))*Math.sin(dLon/2)**2;
        const km=6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
        if (km>Number(filters.radius)) continue;
      }
      matches.push({id:item.id,user_id:item.user_id,name:item.name});
    }
    return matches;
  };

  ListingReport.create = async ({listingId,reporterId,reason,details}) => {
    const id=uuidv4();
    await run('INSERT INTO listing_reports(id,listing_id,reporter_id,reason,details) VALUES(?,?,?,?,?)',id,listingId,reporterId,reason,details||null);
    return get('SELECT * FROM listing_reports WHERE id=?',id);
  };
  ListingReport.findAll = (status='pending') => {
    const safe=['pending','dismissed','actioned'].includes(status)?status:'pending';
    return all('SELECT r.*,l.title AS listing_title,l.status AS listing_status,l.seller_id,seller.name AS seller_name,reporter.name AS reporter_name,reporter.email AS reporter_email,moderator.name AS moderator_name FROM listing_reports r LEFT JOIN listings l ON l.id=r.listing_id LEFT JOIN users seller ON seller.id=l.seller_id JOIN users reporter ON reporter.id=r.reporter_id LEFT JOIN users moderator ON moderator.id=r.moderator_id WHERE r.status=? ORDER BY r.created_at ASC LIMIT 200',safe);
  };
  ListingReport.findById = (id) => get('SELECT * FROM listing_reports WHERE id=?',id);
  ListingReport.resolve = (id,moderatorId,status,note) => run("UPDATE listing_reports SET status=?,moderator_id=?,moderator_note=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'",status,moderatorId,note||null,id);

  UserNotification.create = async ({userId,type,actorId,targetType,targetId,data={}}) => {
    const id=uuidv4();
    await run('INSERT INTO user_notifications(id,user_id,type,actor_id,target_type,target_id,data) VALUES(?,?,?,?,?,?,?)',id,userId,type,actorId||null,targetType||null,targetId||null,JSON.stringify(data));
    return id;
  };
  UserNotification.findForUser = async (userId,limit=30) => {
    const safe=Math.max(1,Math.min(100,Number(limit)||30));
    const notifications=await all("SELECT n.id,n.type,n.actor_id,n.target_type,n.target_id,n.data,n.read_at,n.created_at,actor.name AS actor_name,listing.title AS listing_title FROM user_notifications n LEFT JOIN users actor ON actor.id=n.actor_id LEFT JOIN listings listing ON n.target_type='listing' AND listing.id=n.target_id WHERE n.user_id=? ORDER BY n.created_at DESC,n.id DESC LIMIT ?",userId,safe);
    const unread=await get('SELECT COUNT(*) AS count FROM user_notifications WHERE user_id=? AND read_at IS NULL',userId);
    return {notifications:notifications.map((row)=>({...row,data:safeJson(row.data)})),unreadCount:Number(unread?.count||0)};
  };
  UserNotification.markRead = async (id,userId) => {
    await run('UPDATE user_notifications SET read_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND read_at IS NULL',id,userId);
    const row=await get('SELECT id,type,actor_id,target_type,target_id,data,read_at,created_at FROM user_notifications WHERE id=? AND user_id=?',id,userId);
    return row ? {...row,data:safeJson(row.data)} : null;
  };
  UserNotification.markAllRead = (userId) => run('UPDATE user_notifications SET read_at=CURRENT_TIMESTAMP WHERE user_id=? AND read_at IS NULL',userId);

  AdminNotification.createForAdmins = async ({type,targetType,targetId,summary}) => db.transaction(async () => {
    const admins=await all('SELECT id FROM users WHERE is_admin=1 AND COALESCE(is_suspended,0)=0');
    for (const admin of admins) {
      await run('INSERT INTO admin_notifications(id,user_id,type,target_type,target_id,summary) VALUES(?,?,?,?,?,?)',uuidv4(),admin.id,type,targetType||null,targetId||null,summary);
    }
  });
  AdminNotification.findForUser = async (userId,limit=30) => {
    const notifications=await all('SELECT id,type,target_type,target_id,summary,read_at,created_at FROM admin_notifications WHERE user_id=? ORDER BY created_at DESC,id DESC LIMIT ?',userId,limit);
    const unread=await get('SELECT COUNT(*) AS count FROM admin_notifications WHERE user_id=? AND read_at IS NULL',userId);
    return {notifications,unreadCount:Number(unread?.count||0)};
  };
  AdminNotification.markRead = async (id,userId) => {
    await run('UPDATE admin_notifications SET read_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND read_at IS NULL',id,userId);
    return get('SELECT id,type,target_type,target_id,summary,read_at,created_at FROM admin_notifications WHERE id=? AND user_id=?',id,userId);
  };
  AdminNotification.markAllRead = (userId) => run('UPDATE admin_notifications SET read_at=CURRENT_TIMESTAMP WHERE user_id=? AND read_at IS NULL',userId);

  AuditLog.findById = (id) => get('SELECT * FROM audit_logs WHERE id=?',id);
  // Keep the PostgreSQL override in sync with AuditLog.findRecent(): the admin
  // review queue depends on review_status being loaded from the persistent table.
  AuditLog.findRecent = async (limit=100) => {
    const entries = await all(`
      SELECT a.id, a.actor_id, a.action, a.target_type, a.target_id, a.summary,
             CASE WHEN length(a.details) <= 50000 THEN a.details ELSE NULL END AS details,
             CASE WHEN length(a.details) > 50000 THEN 1 ELSE 0 END AS details_redacted,
             a.created_at,
             u.name AS actor_name, u.email AS actor_email,
             COALESCE(r.status, 'open') AS review_status, r.notes AS review_notes,
             r.assigned_to, assigned.name AS assigned_to_name,
             r.reviewed_by, reviewer.name AS reviewed_by_name, r.reviewed_at
      FROM audit_logs a
      LEFT JOIN users u ON u.id = a.actor_id
      LEFT JOIN audit_log_reviews r ON r.audit_log_id = a.id
      LEFT JOIN users assigned ON assigned.id = r.assigned_to
      LEFT JOIN users reviewer ON reviewer.id = r.reviewed_by
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT ?
    `, limit);

    return entries.map((entry) => ({
      ...entry,
      details: entry.details ? JSON.stringify(AuditLog.sanitizeDetails(entry.details)) : null,
    }));
  };
  AuditLog.record = async ({id=uuidv4(),actorId,action,targetType,targetId,summary,details,notificationType='audit'}) => db.transaction(async () => {
    await run('INSERT INTO audit_logs(id,actor_id,action,target_type,target_id,summary,details) VALUES(?,?,?,?,?,?,?)',id,actorId||null,action,targetType||null,targetId||null,summary,details?JSON.stringify(details):null);
    await AdminNotification.createForAdmins({type:notificationType,targetType,targetId,summary});
    return AuditLog.findById(id);
  });
  ModerationAction.create = async ({adminId,action,targetType,targetId,reason}) => db.transaction(async () => {
    const id=uuidv4();
    const result=await run('INSERT INTO moderation_actions(id,admin_id,action,target_type,target_id,reason) VALUES(?,?,?,?,?,?)',id,adminId,action,targetType,targetId,reason||null);
    await AuditLog.record({id,actorId:adminId,action,targetType,targetId,summary:reason||action});
    return result;
  });
}

module.exports = registerPostgresAccount;
