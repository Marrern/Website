const db = require('../config/database');
const User = require('./User');
const Category = require('./Category');
const Listing = require('./Listing');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');

const get = (sql, ...args) => db.prepare(sql).get(...args);
const all = (sql, ...args) => db.prepare(sql).all(...args);
const run = (sql, ...args) => db.prepare(sql).run(...args);
const countOf = (value) => Number(value || 0);

function registerPostgresCore() {
  if (!db.isPostgres) return;

  Category.findAll = async () => all(
    "SELECT c.*, (SELECT COUNT(*) FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.status='active' AND COALESCE(u.is_suspended,0)=0 AND (l.category_id=c.id OR l.category_id IN (SELECT id FROM categories ch WHERE ch.parent_id=c.id))) AS listing_count FROM categories c WHERE c.parent_id IS NULL ORDER BY c.name"
  );
  Category.findById = (id) => get('SELECT * FROM categories WHERE id=?', id);
  Category.findBySlug = (slug) => get('SELECT * FROM categories WHERE slug=?', slug);
  Category.create = async (item) => {
    await run('INSERT INTO categories(id,name,slug,icon,description,parent_id) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,slug=EXCLUDED.slug,icon=EXCLUDED.icon,description=EXCLUDED.description,parent_id=EXCLUDED.parent_id',
      item.id, item.name, item.slug, item.icon || null, item.description || null, item.parent_id || null);
    return Category.findById(item.id);
  };
  Category.findSubcategories = (parentId) => all(
    "SELECT c.*, (SELECT COUNT(*) FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.status='active' AND l.category_id=c.id AND COALESCE(u.is_suspended,0)=0) AS listing_count FROM categories c WHERE c.parent_id=? ORDER BY c.name",
    parentId
  );
  Category.findParent = (category) => category && category.parent_id ? Category.findById(category.parent_id) : Promise.resolve(null);

  User.findByEmail = (email) => get('SELECT * FROM users WHERE LOWER(email)=LOWER(?)', email);
  User.findByGoogleId = (googleId) => get('SELECT * FROM users WHERE google_id=?', googleId);
  User.findById = (id) => get('SELECT id,name,email,phone,location,avatar,banner,bio,phone_visible,email_visible,location_visible,is_verified,email_verified,is_admin,is_owner,is_suspended,suspension_reason,auth_provider,created_at FROM users WHERE id=?', id);
  User.getSalesStats = async (id) => {
    const row = await get("SELECT COUNT(*) AS count,COALESCE(SUM(o.amount),0) AS total_revenue FROM sales s JOIN offers o ON o.id=s.offer_id WHERE s.seller_id=? AND s.status='completed'", id);
    return { total_sales: countOf(row && row.count), total_revenue: Number(row && row.total_revenue || 0) };
  };
  User.getPurchasesStats = async (id) => {
    const row = await get("SELECT COUNT(*) AS count,COALESCE(SUM(o.amount),0) AS total_spent FROM sales s JOIN offers o ON o.id=s.offer_id WHERE s.buyer_id=? AND s.status='completed'", id);
    return { total_purchases: countOf(row && row.count), total_spent: Number(row && row.total_spent || 0) };
  };
  User.findOrCreateGoogleUser = async ({ googleId, email, name, avatar }) => db.transaction(async () => {
    const normalizedEmail = String(email).trim().toLowerCase();
    const displayName = String(name || normalizedEmail.split('@')[0] || 'Suq User').trim() || 'Suq User';
    const existing = await User.findByGoogleId(googleId) || await User.findByEmail(normalizedEmail);
    if (existing) {
      if (existing.google_id && existing.google_id !== googleId) return { error: 'GOOGLE_ACCOUNT_MISMATCH' };
      if (!existing.email_verified) {
        const replacementHash = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 10);
        await run("UPDATE users SET password=?,auth_provider='google',google_id=?,email_verified=1,avatar=COALESCE(NULLIF(avatar,''),?),updated_at=CURRENT_TIMESTAMP WHERE id=?",
          replacementHash, googleId, avatar || null, existing.id);
        await run('DELETE FROM email_verification_tokens WHERE user_id=?', existing.id);
      } else {
        await run("UPDATE users SET google_id=COALESCE(google_id,?),avatar=COALESCE(NULLIF(avatar,''),?),updated_at=CURRENT_TIMESTAMP WHERE id=?",
          googleId, avatar || null, existing.id);
      }
      return { user: await User.findById(existing.id), created: false };
    }
    const id = uuidv4();
    const randomHash = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 10);
    const isOwner = User.configuredOwnerEmails().has(normalizedEmail) ? 1 : 0;
    const isAdmin = isOwner || User.configuredAdminEmails().has(normalizedEmail) ? 1 : 0;
    await run("INSERT INTO users(id,name,email,password,phone,location,avatar,email_verified,is_admin,is_owner,auth_provider,google_id) VALUES(?,?,?,?,?,?,?,1,?,?,'google',?)",
      id, displayName, normalizedEmail, randomHash, '', 'Malta', avatar || null, isAdmin, isOwner, googleId);
    return { user: await User.findById(id), created: true };
  });
  User.create = async (item) => {
    const normalizedEmail = String(item.email).trim().toLowerCase();
    const isOwner = User.configuredOwnerEmails().has(normalizedEmail) ? 1 : 0;
    const isAdmin = isOwner || User.configuredAdminEmails().has(normalizedEmail) ? 1 : 0;
    const hash = bcrypt.hashSync(item.password, 10);
    await run('INSERT INTO users(id,name,email,password,phone,location,email_verified,is_admin,is_owner) VALUES(?,?,?,?,?,?,?,?,?)',
      item.id, item.name, normalizedEmail, hash, item.phone || null, item.location || 'Malta',
      item.email_verified === false ? 0 : 1, isAdmin, isOwner);
    return User.findById(item.id);
  };
  User.findForModeration = async (search = '') => {
    const q = String(search || '').trim();
    return all("SELECT id,name,email,is_admin,is_owner,is_suspended,suspension_reason,created_at FROM users WHERE (?='' OR name ILIKE ? OR email ILIKE ?) ORDER BY is_suspended DESC,created_at DESC LIMIT 100",
      q, '%' + q + '%', '%' + q + '%');
  };
  User.setSuspended = async (id, suspended, reason = null) => {
    const result = await run('UPDATE users SET is_suspended=?,suspension_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND is_admin=0',
      suspended ? 1 : 0, suspended ? reason : null, id);
    return result.changes ? User.findById(id) : null;
  };
  User.setAdmin = async (id, enabled) => {
    const result = await run('UPDATE users SET is_admin=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND is_owner=0', enabled ? 1 : 0, id);
    return result.changes ? User.findById(id) : null;
  };
  User.update = async (id, updates) => db.transaction(async () => {
    const allowed = new Set(['name','phone','location','avatar','banner','bio','phone_visible','email_visible','location_visible']);
    const fields = [], values = [];
    let phoneChanged = false;
    if (Object.prototype.hasOwnProperty.call(updates, 'phone')) {
      const current = await get('SELECT phone FROM users WHERE id=? FOR UPDATE', id);
      phoneChanged = !!current && User.normalizePhone(current.phone) !== User.normalizePhone(updates.phone);
    }
    for (const [key, value] of Object.entries(updates)) {
      if (allowed.has(key)) { fields.push(key + '=?'); values.push(value); }
    }
    if (phoneChanged) fields.push('is_verified=0');
    if (!fields.length) return null;
    values.push(id);
    await run('UPDATE users SET ' + fields.join(',') + ',updated_at=CURRENT_TIMESTAMP WHERE id=?', ...values);
    return User.findById(id);
  });
  User.setVerifiedPhone = async (id, phone) => {
    const result = await run('UPDATE users SET phone=?,is_verified=1,updated_at=CURRENT_TIMESTAMP WHERE id=?', phone, id);
    return result.changes ? User.findById(id) : null;
  };

  const distanceSql = (lat, lon) => '6371*2*asin(sqrt(LEAST(1.0,sin(radians((' + lat + '-?)/2))*sin(radians((' + lat + '-?)/2))+cos(radians(?))*cos(radians(' + lat + '))*sin(radians((' + lon + '-?)/2))*sin(radians((' + lon + '-?)/2)))))';
  const distanceParams = (lat, lon) => [lat, lat, lat, lon, lon];
  const addLocationFilters = (sql, params, filters, alias) => {
    const col = (name) => (alias ? alias + '.' : '') + name;
    if (filters.location && !filters.radius) { sql += ' AND ' + col('location') + ' ILIKE ?'; params.push('%' + filters.location + '%'); }
    if (filters.island) {
      // PostgreSQL NULL handling matters here: legacy listings often have a locality
      // name but no coordinates. Treat missing coordinate comparisons as FALSE so
      // NOT gozo still includes those listings in Malta results.
      const gozo = "(COALESCE(LOWER(COALESCE(" + col('location') + ",'')) LIKE '%gozo%', FALSE) OR COALESCE((" + col('location_latitude') + ' BETWEEN 36.0 AND 36.12 AND ' + col('location_longitude') + ' BETWEEN 14.14 AND 14.32), FALSE))';
      sql += filters.island === 'gozo' ? ' AND ' + gozo : ' AND NOT ' + gozo;
    }
    if (filters.radius) {
      sql += ' AND ' + col('location_latitude') + ' IS NOT NULL AND ' + col('location_longitude') + ' IS NOT NULL AND ' + distanceSql(col('location_latitude'), col('location_longitude')) + ' <= ?';
      params.push(...distanceParams(filters.latitude, filters.longitude), filters.radius);
    }
    return sql;
  };
  Listing.findAll = async (filters = {}) => {
    const { page=1,limit=20,category,search,minPrice,maxPrice,location,island,latitude,longitude,radius } = filters;
    const sortMap = { recent:'l.created_at DESC',oldest:'l.created_at ASC',price_asc:'l.price ASC NULLS LAST',price_desc:'l.price DESC NULLS LAST',popular:'l.views DESC,l.created_at DESC' };
    const sort = sortMap[filters.sort] || 'l.created_at DESC';
    const dist = radius ? ',ROUND((' + distanceSql('l.location_latitude','l.location_longitude') + ')::numeric,1) AS distance_km' : '';
    let sql = "SELECT l.*,u.name AS seller_name,u.location AS seller_location,c.name AS category_name,c.slug AS category_slug,parent.name AS parent_category_name,parent.slug AS parent_category_slug" + dist +
      " FROM listings l JOIN users u ON u.id=l.seller_id LEFT JOIN categories c ON c.id=l.category_id LEFT JOIN categories parent ON parent.id=c.parent_id WHERE l.status='active' AND COALESCE(u.is_suspended,0)=0";
    const params = radius ? distanceParams(latitude,longitude) : [];
    if (Array.isArray(category) && category.length) { sql += ' AND l.category_id IN (' + category.map(() => '?').join(',') + ')'; params.push(...category); }
    else if (category) { sql += ' AND l.category_id=?'; params.push(category); }
    if (search) { sql += ' AND (l.title ILIKE ? OR l.description ILIKE ?)'; params.push('%'+search+'%','%'+search+'%'); }
    if (minPrice !== undefined) { sql += ' AND l.price>=?'; params.push(minPrice); }
    if (maxPrice !== undefined) { sql += ' AND l.price<=?'; params.push(maxPrice); }
    sql = addLocationFilters(sql,params,{location,island,latitude,longitude,radius},'l');
    sql += ' ORDER BY ' + sort + ' LIMIT ? OFFSET ?';
    params.push(Number(limit), (Number(page)-1)*Number(limit));
    return (await all(sql,...params)).map((item) => Listing.parseImages(item));
  };
  Listing.count = async (filters = {}) => {
    const { category,search,minPrice,maxPrice,location,island,latitude,longitude,radius } = filters;
    let sql = "SELECT COUNT(*) AS count FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.status='active' AND COALESCE(u.is_suspended,0)=0";
    const params = [];
    if (Array.isArray(category) && category.length) { sql += ' AND l.category_id IN ('+category.map(()=>'?').join(',')+')'; params.push(...category); }
    else if (category) { sql += ' AND l.category_id=?'; params.push(category); }
    if (search) { sql += ' AND (l.title ILIKE ? OR l.description ILIKE ?)'; params.push('%'+search+'%','%'+search+'%'); }
    if (minPrice !== undefined) { sql += ' AND l.price>=?'; params.push(minPrice); }
    if (maxPrice !== undefined) { sql += ' AND l.price<=?'; params.push(maxPrice); }
    sql = addLocationFilters(sql,params,{location,island,latitude,longitude,radius},'l');
    const row = await get(sql,...params);
    return countOf(row && row.count);
  };
  Listing.findById = async (id) => {
    const item = await get("SELECT l.*,u.name AS seller_name,u.location AS seller_location,u.phone AS seller_phone,u.email AS seller_email,u.phone_visible AS seller_phone_visible,u.email_visible AS seller_email_visible,u.location_visible AS seller_location_visible,u.avatar AS seller_avatar,u.is_verified AS seller_verified,c.name AS category_name,c.slug AS category_slug,parent.name AS parent_category_name,parent.slug AS parent_category_slug,COALESCE(u.is_suspended,0) AS seller_suspended FROM listings l JOIN users u ON u.id=l.seller_id LEFT JOIN categories c ON c.id=l.category_id LEFT JOIN categories parent ON parent.id=c.parent_id WHERE l.id=?", id);
    if (!item) return undefined;
    item.seller_phone = item.seller_phone_visible ? item.seller_phone : null;
    item.seller_email = item.seller_email_visible ? item.seller_email : null;
    item.seller_location = item.seller_location_visible ? item.seller_location : null;
    return Listing.parseImages(item);
  };
  Listing.incrementViews = (id) => run('UPDATE listings SET views=views+1 WHERE id=?', id);
  Listing.setModerationStatus = async (id,status) => db.transaction(async () => {
    const desired = status === 'removed' ? 'removed' : 'active';
    const old = desired === 'removed' ? 'active' : 'removed';
    const result = await run('UPDATE listings SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status=?',desired,id,old);
    return result.changes ? Listing.findById(id) : null;
  });
  Listing.setSellerStatus = async (id,sellerId,status) => db.transaction(async () => {
    const result = status === 'active'
      ? await run("UPDATE listings SET status='active',expires_at=CURRENT_TIMESTAMP+INTERVAL '30 days',expiration_notice_sent_at=NULL,expired_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND seller_id=? AND status='unavailable'",id,sellerId)
      : await run("UPDATE listings SET status=?,expires_at=NULL,expiration_notice_sent_at=NULL,expired_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND seller_id=? AND status IN ('active','unavailable')",status,id,sellerId);
    return result.changes ? Listing.findById(id) : null;
  });
  Listing.renew = async (id,sellerId) => db.transaction(async () => {
    const result = await run("UPDATE listings SET status='active',expires_at=CURRENT_TIMESTAMP+INTERVAL '30 days',expiration_notice_sent_at=NULL,expired_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND seller_id=? AND status IN ('active','expired') AND expires_at<=CURRENT_TIMESTAMP+INTERVAL '3 days' AND expires_at>CURRENT_TIMESTAMP-INTERVAL '3 days'",id,sellerId);
    return result.changes ? Listing.findById(id) : null;
  });
  Listing.findForModeration = async ({status='active',search=''} = {}) => {
    const safeStatus = ['active','removed','sold','unavailable','expired','deleted'].includes(status) ? status : 'active';
    const q = String(search || '').trim();
    const rows = await all("SELECT l.*,u.name AS seller_name,u.email AS seller_email,u.is_suspended AS seller_suspended,c.name AS category_name,c.slug AS category_slug,parent.name AS parent_category_name,parent.slug AS parent_category_slug FROM listings l JOIN users u ON u.id=l.seller_id LEFT JOIN categories c ON c.id=l.category_id LEFT JOIN categories parent ON parent.id=c.parent_id WHERE l.status=? AND (?='' OR l.title ILIKE ? OR u.name ILIKE ? OR u.email ILIKE ?) ORDER BY l.created_at DESC LIMIT 100",
      safeStatus,q,'%'+q+'%','%'+q+'%','%'+q+'%');
    return rows.map(Listing.parseImages);
  };
  Listing.create = async (data) => db.transaction(async () => {
    const centroid = Listing.resolveLocalityCoordinates(data.location);
    await run("INSERT INTO listings(id,title,description,price,original_price,category_id,condition,location,location_latitude,location_longitude,images,vehicle_details,attributes,seller_id,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP+INTERVAL '30 days')",
      data.id,data.title,data.description,data.price ?? null,data.original_price ?? null,data.category_id || null,data.condition || 'used',data.location || 'Malta',
      data.location_latitude ?? (centroid && centroid.latitude) ?? null,data.location_longitude ?? (centroid && centroid.longitude) ?? null,
      JSON.stringify(data.images || []),data.vehicle_details ? JSON.stringify(data.vehicle_details) : null,data.attributes ? JSON.stringify(data.attributes) : null,data.seller_id);
    return Listing.findById(data.id);
  });
  Listing.update = async (id,updates,sellerId) => db.transaction(async () => {
    const normalized = { ...updates };
    if (Object.prototype.hasOwnProperty.call(normalized,'location') && !(normalized.location_latitude != null && normalized.location_longitude != null)) {
      const centroid = Listing.resolveLocalityCoordinates(normalized.location);
      if (centroid) { normalized.location_latitude=centroid.latitude; normalized.location_longitude=centroid.longitude; }
    }
    if (Object.prototype.hasOwnProperty.call(normalized,'price')) {
      const current = await get('SELECT price FROM listings WHERE id=? AND seller_id=? FOR UPDATE',id,sellerId);
      if (current && current.price !== null && normalized.price !== null && normalized.price < current.price) normalized.original_price=current.price;
      else if (current && normalized.price !== null && (current.price === null || normalized.price >= current.price)) normalized.original_price=null;
    }
    const allowed = new Set(['title','description','price','original_price','category_id','condition','location','location_latitude','location_longitude','images','vehicle_details','attributes']);
    const fields=[],values=[];
    for (const [key,value] of Object.entries(normalized)) {
      if (!allowed.has(key)) continue;
      fields.push(key+'=?');
      values.push(['images','vehicle_details','attributes'].includes(key) ? (value == null ? null : JSON.stringify(value)) : value);
    }
    if (!fields.length) return null;
    values.push(id,sellerId);
    const result = await run('UPDATE listings SET '+fields.join(',')+',updated_at=CURRENT_TIMESTAMP WHERE id=? AND seller_id=?',...values);
    return result.changes ? Listing.findById(id) : null;
  });
  Listing.delete = (id,sellerId) => run('DELETE FROM listings WHERE id=? AND seller_id=?',id,sellerId);
  Listing.findBySeller = async (sellerId,{page=1,limit=20,publicView=false} = {}) => {
    const visibility = publicView ? " AND l.status NOT IN ('removed','unavailable','expired','deleted') AND COALESCE(u.is_suspended,0)=0" : '';
    const rows = await all('SELECT l.*,c.name AS category_name,c.slug AS category_slug,parent.name AS parent_category_name,parent.slug AS parent_category_slug FROM listings l JOIN users u ON u.id=l.seller_id LEFT JOIN categories c ON c.id=l.category_id LEFT JOIN categories parent ON parent.id=c.parent_id WHERE l.seller_id=? AND l.status<>\'deleted\''+visibility+' ORDER BY l.created_at DESC LIMIT ? OFFSET ?',
      sellerId,Number(limit),(Number(page)-1)*Number(limit));
    return rows.map(Listing.parseImages);
  };
  Listing.findRecent = async (limit=10) => {
    const rows = await all("SELECT l.*,u.name AS seller_name,u.location AS seller_location,c.name AS category_name,c.slug AS category_slug,parent.name AS parent_category_name,parent.slug AS parent_category_slug FROM listings l JOIN users u ON u.id=l.seller_id LEFT JOIN categories c ON c.id=l.category_id LEFT JOIN categories parent ON parent.id=c.parent_id WHERE l.status='active' AND COALESCE(u.is_suspended,0)=0 ORDER BY l.created_at DESC LIMIT ?",limit);
    return rows.map(Listing.parseImages);
  };
}

module.exports = registerPostgresCore;
