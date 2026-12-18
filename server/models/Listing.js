const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');

const EARTH_RADIUS_KM = 6371;
const LEGACY_LOCALITY_CENTROIDS = [
  { name: 'sliema', latitude: 35.912, longitude: 14.501 },
  { name: 'valletta', latitude: 35.8992, longitude: 14.5141 },
  { name: 'st julians', latitude: 35.9184, longitude: 14.4891 },
  { name: 'san gwann', latitude: 35.9054, longitude: 14.4808 },
  { name: 'swieqi', latitude: 35.9204, longitude: 14.4817 },
  { name: 'gzira', latitude: 35.9059, longitude: 14.4936 },
  { name: 'ta xbiex', latitude: 35.8993, longitude: 14.495 },
  { name: 'msida', latitude: 35.8977, longitude: 14.4895 },
  { name: 'birkirkara', latitude: 35.8978, longitude: 14.4611 },
  { name: 'mosta', latitude: 35.909, longitude: 14.426 },
  { name: 'naxxar', latitude: 35.913, longitude: 14.443 },
  { name: 'attard', latitude: 35.8897, longitude: 14.4421 },
  { name: 'balzan', latitude: 35.9002, longitude: 14.454 },
  { name: 'lija', latitude: 35.9004, longitude: 14.446 },
  { name: 'rabat', latitude: 35.8815, longitude: 14.3987 },
  { name: 'mellieha', latitude: 35.9564, longitude: 14.3622 },
  { name: 'st pauls bay', latitude: 35.9485, longitude: 14.4059 },
  { name: 'bugibba', latitude: 35.9502, longitude: 14.4125 },
  { name: 'qawra', latitude: 35.9548, longitude: 14.422 },
  { name: 'qormi', latitude: 35.876, longitude: 14.472 },
  { name: 'hamrun', latitude: 35.8849, longitude: 14.484 },
  { name: 'santa venera', latitude: 35.889, longitude: 14.476 },
  { name: 'paola', latitude: 35.873, longitude: 14.498 },
  { name: 'fgura', latitude: 35.8702, longitude: 14.513 },
  { name: 'tarxien', latitude: 35.865, longitude: 14.511 },
  { name: 'zejtun', latitude: 35.855, longitude: 14.533 },
  { name: 'zabbar', latitude: 35.8769, longitude: 14.535 },
  { name: 'marsaskala', latitude: 35.8626, longitude: 14.5673 },
  { name: 'marsaxlokk', latitude: 35.8417, longitude: 14.544 },
  { name: 'birzebbuga', latitude: 35.8258, longitude: 14.526 },
  { name: 'siggiewi', latitude: 35.855, longitude: 14.437 },
  { name: 'zurrieq', latitude: 35.8315, longitude: 14.474 },
  { name: 'ghaxaq', latitude: 35.8472, longitude: 14.5169 },
  { name: 'mgarr', latitude: 35.921, longitude: 14.367 },
  { name: 'dingli', latitude: 35.8616, longitude: 14.3817 },
  { name: 'nadur', latitude: 36.0374, longitude: 14.294 },
  { name: 'qala', latitude: 36.036, longitude: 14.309 },
  { name: 'xaghra', latitude: 36.05, longitude: 14.264 },
  { name: 'xewkija', latitude: 36.032, longitude: 14.259 },
  { name: 'ghajnsielem', latitude: 36.025, longitude: 14.288 },
  { name: 'marsalforn', latitude: 36.072, longitude: 14.259 },
  { name: 'gharb', latitude: 36.060, longitude: 14.208 },
  { name: 'xlendi', latitude: 36.03, longitude: 14.217 },
  { name: 'sannat', latitude: 36.024, longitude: 14.245 },
  { name: 'kercem', latitude: 36.041, longitude: 14.226 },
  { name: 'victoria', latitude: 36.0441, longitude: 14.239 },
];

function getLegacyLocalityCentroid(location) {
  const normalizedLocation = String(location || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, '')
    .toLowerCase();

  if (normalizedLocation.includes('gozo')) {
    return LEGACY_LOCALITY_CENTROIDS.find(({ name }) => name === 'victoria');
  }
  const localityText = normalizedLocation.replace(/[^a-z0-9]+/g, ' ').trim();
  return LEGACY_LOCALITY_CENTROIDS.find(({ name }) => {
    const locality = name.replace(/[^a-z0-9]+/g, ' ').trim();
    return localityText === locality
      || localityText.startsWith(`${locality} `)
      || localityText.includes(` ${locality} `);
  });
}

function getDistanceSql(latitudeColumn, longitudeColumn) {
  const latitudeDelta = `radians((${latitudeColumn} - ?) / 2)`;
  const longitudeDelta = `radians((${longitudeColumn} - ?) / 2)`;
  const haversine = `sin(${latitudeDelta}) * sin(${latitudeDelta})
    + cos(radians(?)) * cos(radians(${latitudeColumn}))
    * sin(${longitudeDelta}) * sin(${longitudeDelta})`;
  // CASE is supported by both SQLite and PostgreSQL; scalar MIN(a, b) is not.
  return `${EARTH_RADIUS_KM} * 2 * asin(sqrt(
    CASE WHEN (${haversine}) > 1 THEN 1 ELSE (${haversine}) END
  ))`;
}

function getDistanceParams(latitude, longitude) {
  const parameters = [latitude, latitude, latitude, longitude, longitude];
  return [...parameters, ...parameters];
}

function appendLocationFilters(query, params, { location, island, latitude, longitude, radius }, alias = '') {
  const column = (name) => alias ? `${alias}.${name}` : name;

  if (location && !radius) {
    query += ` AND ${column('location')} LIKE ?`;
    params.push(`%${location}%`);
  }

  if (island) {
    const listingLocation = column('location');
    const listingLatitude = column('location_latitude');
    const listingLongitude = column('location_longitude');
    // Keep listings without GPS coordinates eligible for the Malta filter.
    // SQL evaluates NOT (false OR NULL) as NULL, which excludes legacy listings
    // whose locality is stored as text but whose coordinates are missing.
    const gozoCondition = `(
      COALESCE(LOWER(COALESCE(${listingLocation}, '')) LIKE '%gozo%', FALSE)
      OR COALESCE((${listingLatitude} BETWEEN 36.0 AND 36.12
        AND ${listingLongitude} BETWEEN 14.14 AND 14.32), FALSE)
    )`;
    query += island === 'gozo'
      ? ` AND ${gozoCondition}`
      : ` AND NOT ${gozoCondition}`;
  }

  if (radius) {
    const listingLatitude = column('location_latitude');
    const listingLongitude = column('location_longitude');
    query += ` AND ${listingLatitude} IS NOT NULL
      AND ${listingLongitude} IS NOT NULL
      AND ${getDistanceSql(listingLatitude, listingLongitude)} <= ?`;
    params.push(...getDistanceParams(latitude, longitude), radius);
  }

  return query;
}

class Listing {
  static resolveLocalityCoordinates(location) {
    return getLegacyLocalityCentroid(location);
  }

  static parseImages(listing) {
    if (listing) {
      listing.images = listing.images ? JSON.parse(listing.images) : [];
      listing.vehicle_details = listing.vehicle_details ? JSON.parse(listing.vehicle_details) : null;
      listing.attributes = listing.attributes ? JSON.parse(listing.attributes) : null;
    }
    return listing;
  }

  static createTable() {
    const stmt = db.prepare(`
      CREATE TABLE IF NOT EXISTS listings (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        price REAL,
        original_price REAL,
        category_id TEXT,
        condition TEXT DEFAULT 'used',
        location TEXT DEFAULT 'Malta',
        location_latitude REAL,
        location_longitude REAL,
        images TEXT,
        vehicle_details TEXT,
        attributes TEXT,
        status TEXT DEFAULT 'active',
        seller_id TEXT NOT NULL,
        views INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        expires_at DATETIME,
        expiration_notice_sent_at DATETIME,
        expired_at DATETIME,
        sold_at DATETIME,
        FOREIGN KEY (category_id) REFERENCES categories(id),
        FOREIGN KEY (seller_id) REFERENCES users(id)
      )
    `);
    stmt.run();
    const columns = db.sync.prepare('PRAGMA table_info(listings)').all();
    if (!columns.some((column) => column.name === 'vehicle_details')) {
      db.sync.prepare('ALTER TABLE listings ADD COLUMN vehicle_details TEXT').run();
    }
    if (!columns.some((column) => column.name === 'attributes')) {
      db.sync.prepare('ALTER TABLE listings ADD COLUMN attributes TEXT').run();
    }
    if (!columns.some((column) => column.name === 'location_latitude')) {
      db.sync.prepare('ALTER TABLE listings ADD COLUMN location_latitude REAL').run();
    }
    if (!columns.some((column) => column.name === 'location_longitude')) {
      db.sync.prepare('ALTER TABLE listings ADD COLUMN location_longitude REAL').run();
    }
    if (!columns.some((column) => column.name === 'expires_at')) {
      db.sync.prepare('ALTER TABLE listings ADD COLUMN expires_at DATETIME').run();
    }
    if (!columns.some((column) => column.name === 'expiration_notice_sent_at')) {
      db.sync.prepare('ALTER TABLE listings ADD COLUMN expiration_notice_sent_at DATETIME').run();
    }
    if (!columns.some((column) => column.name === 'expired_at')) {
      db.sync.prepare('ALTER TABLE listings ADD COLUMN expired_at DATETIME').run();
    }
    if (!columns.some((column) => column.name === 'sold_at')) {
      db.sync.prepare('ALTER TABLE listings ADD COLUMN sold_at DATETIME').run();
    }
    db.sync.prepare("UPDATE listings SET sold_at = COALESCE(updated_at, created_at) WHERE status = 'sold' AND sold_at IS NULL").run();
    if (!columns.some((column) => column.name === 'original_price')) {
      db.sync.prepare('ALTER TABLE listings ADD COLUMN original_price REAL').run();
    }
    db.sync.prepare(`
      UPDATE listings
      SET expires_at = CASE
        WHEN status IN ('sold', 'unavailable', 'removed', 'deleted') THEN NULL
        ELSE datetime(created_at, '+30 days')
      END
      WHERE expires_at IS NULL
    `).run();
    const listingsWithoutCoordinates = db.sync.prepare(`
      SELECT id, location
      FROM listings
      WHERE location_latitude IS NULL AND location_longitude IS NULL
    `).all();
    const updateCoordinates = db.prepare(`
      UPDATE listings SET location_latitude = ?, location_longitude = ?
      WHERE id = ? AND location_latitude IS NULL AND location_longitude IS NULL
    `);
    const backfillLegacyCoordinates = db.sync.transaction(() => {
      listingsWithoutCoordinates.forEach((listing) => {
        const centroid = getLegacyLocalityCentroid(listing.location);
        if (centroid) updateCoordinates.run(centroid.latitude, centroid.longitude, listing.id);
      });
    });
    backfillLegacyCoordinates();
    db.sync.prepare('CREATE INDEX IF NOT EXISTS idx_listings_category_status_created ON listings(category_id, status, created_at)').run();
    db.sync.prepare('CREATE INDEX IF NOT EXISTS idx_listings_status_expires_at ON listings(status, expires_at)').run();
  }

  static findAll({
    page = 1,
    limit = 20,
    category,
    search,
    minPrice,
    maxPrice,
    location,
    island,
    latitude,
    longitude,
    radius,
    sort = 'created_at DESC',
  } = {}) {
    const distanceSelect = radius
      ? `, (ROUND(${getDistanceSql('l.location_latitude', 'l.location_longitude')} * 10.0) / 10.0) AS distance_km`
      : '';
    let query = `
      SELECT l.*, u.name as seller_name, u.location as seller_location,
             u.trusted_seller as seller_verified,
             c.name as category_name, c.slug as category_slug,
             parent.name as parent_category_name, parent.slug as parent_category_slug
             ${distanceSelect}
      FROM listings l
      JOIN users u ON l.seller_id = u.id
      LEFT JOIN categories c ON l.category_id = c.id
      LEFT JOIN categories parent ON c.parent_id = parent.id
      WHERE l.status = 'active' AND COALESCE(u.is_suspended, 0) = 0
    `;
    const params = radius ? getDistanceParams(latitude, longitude) : [];

    if (Array.isArray(category) && category.length > 0) {
      query += ` AND l.category_id IN (${category.map(() => '?').join(', ')})`;
      params.push(...category);
    } else if (category) {
      query += ' AND l.category_id = ?';
      params.push(category);
    }
    if (search) {
      query += ' AND (l.title LIKE ? OR l.description LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    if (minPrice !== undefined) {
      query += ' AND l.price >= ?';
      params.push(minPrice);
    }
    if (maxPrice !== undefined) {
      query += ' AND l.price <= ?';
      params.push(maxPrice);
    }
    query = appendLocationFilters(query, params, { location, island, latitude, longitude, radius }, 'l');

    query += ` ORDER BY ${sort}`;
    query += ' LIMIT ? OFFSET ?';
    params.push(parseInt(limit), (parseInt(page) - 1) * parseInt(limit));

    return db.sync.prepare(query).all(...params).map((listing) => this.parseImages(listing));
  }

  static count({ category, search, minPrice, maxPrice, location, island, latitude, longitude, radius } = {}) {
    let query = `
      SELECT COUNT(*) as count
      FROM listings l
      JOIN users u ON u.id = l.seller_id
      WHERE l.status = ? AND COALESCE(u.is_suspended, 0) = 0
    `;
    const params = ['active'];

    if (Array.isArray(category) && category.length > 0) {
      query += ` AND category_id IN (${category.map(() => '?').join(', ')})`;
      params.push(...category);
    } else if (category) {
      query += ' AND category_id = ?';
      params.push(category);
    }
    if (search) {
      query += ' AND (title LIKE ? OR description LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    if (minPrice !== undefined) {
      query += ' AND price >= ?';
      params.push(minPrice);
    }
    if (maxPrice !== undefined) {
      query += ' AND price <= ?';
      params.push(maxPrice);
    }
    query = appendLocationFilters(query, params, { location, island, latitude, longitude, radius }, 'l');

    return db.sync.prepare(query).get(...params).count;
  }

  static findById(id) {
    const listing = db.sync.prepare(`
      SELECT l.*, u.name as seller_name, u.location as seller_location, u.phone as seller_phone,
             u.email as seller_email, u.phone_visible as seller_phone_visible, u.email_visible as seller_email_visible,
             u.location_visible as seller_location_visible, u.avatar as seller_avatar, u.trusted_seller as seller_verified,
             c.name as category_name, c.slug as category_slug,
             parent.name as parent_category_name, parent.slug as parent_category_slug,
             COALESCE(u.is_suspended, 0) AS seller_suspended
      FROM listings l
      JOIN users u ON l.seller_id = u.id
      LEFT JOIN categories c ON l.category_id = c.id
      LEFT JOIN categories parent ON c.parent_id = parent.id
      WHERE l.id = ?
    `).get(id);

    if (!listing) return undefined;
    listing.seller_phone = listing.seller_phone_visible ? listing.seller_phone : null;
    listing.seller_email = listing.seller_email_visible ? listing.seller_email : null;
    listing.seller_location = listing.seller_location_visible ? listing.seller_location : null;
    return this.parseImages(listing);
  }

  static incrementViews(id) {
    db.sync.prepare('UPDATE listings SET views = views + 1 WHERE id = ?').run(id);
  }

  static setModerationStatus(id, status) {
    const result = status === 'removed'
      ? db.sync.prepare(`
        UPDATE listings SET status = 'removed', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'active'
      `).run(id)
      : db.sync.prepare(`
        UPDATE listings SET status = 'active', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'removed'
      `).run(id);
    return result.changes ? this.findById(id) : null;
  }

  static setSellerStatus(id, sellerId, status) {
    let result;
    if (status === 'active') {
      result = db.sync.prepare(`
        UPDATE listings
        SET status = 'active', expires_at = datetime('now', '+30 days'),
            sold_at = NULL, expiration_notice_sent_at = NULL, expired_at = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND seller_id = ? AND status = 'unavailable'
      `).run(id, sellerId);
    } else {
      result = db.sync.prepare(`
        UPDATE listings
        SET status = ?, sold_at = CASE WHEN ? = 'sold' THEN CURRENT_TIMESTAMP ELSE NULL END,
            expires_at = NULL, expiration_notice_sent_at = NULL,
            expired_at = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND seller_id = ? AND status IN ('active', 'unavailable')
      `).run(status, status, id, sellerId);
    }
    return result.changes ? this.findById(id) : null;
  }

  static renew(id, sellerId) {
    const result = db.sync.prepare(`
      UPDATE listings
      SET status = 'active', expires_at = datetime('now', '+30 days'),
          expiration_notice_sent_at = NULL, expired_at = NULL,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND seller_id = ?
        AND status IN ('active', 'expired')
        AND datetime(expires_at) <= datetime('now', '+3 days')
        AND datetime(expires_at) > datetime('now', '-3 days')
    `).run(id, sellerId);
    return result.changes ? this.findById(id) : null;
  }

  static findForModeration({ status = 'active', search = '' } = {}) {
    const validStatus = ['all', 'review', 'active', 'removed', 'sold', 'unavailable', 'expired', 'deleted'].includes(status) ? status : 'active';
    const query = typeof search === 'string' ? search.trim() : '';
    return db.sync.prepare(`
      SELECT l.*, u.name AS seller_name, u.email AS seller_email, u.avatar AS seller_avatar,
             u.trusted_seller AS seller_verified, u.is_suspended AS seller_suspended,
             c.name AS category_name, c.slug AS category_slug,
             parent.name AS parent_category_name, parent.slug AS parent_category_slug
      FROM listings l
      JOIN users u ON u.id = l.seller_id
      LEFT JOIN categories c ON l.category_id = c.id
      LEFT JOIN categories parent ON c.parent_id = parent.id
      WHERE (? = 'all' OR (? = 'review' AND EXISTS (SELECT 1 FROM listing_reports pending_report WHERE pending_report.listing_id = l.id AND pending_report.status = 'pending')) OR l.status = ?)
        AND (? = '' OR l.title LIKE ? OR u.name LIKE ? OR u.email LIKE ? OR l.id LIKE ?)
      ORDER BY l.created_at DESC
      LIMIT 100
    `).all(validStatus, validStatus, validStatus, query, `%${query}%`, `%${query}%`, `%${query}%`, `%${query}%`)
      .map((listing) => this.parseImages(listing));
  }

  static create(listingData) {
    const {
      id,
      title,
      description,
      price,
      original_price,
      category_id,
      condition,
      location,
      location_latitude,
      location_longitude,
      images,
      vehicle_details,
      attributes,
      seller_id,
    } = listingData;
    const localityCentroid = getLegacyLocalityCentroid(location);
    const latitude = location_latitude ?? localityCentroid?.latitude ?? null;
    const longitude = location_longitude ?? localityCentroid?.longitude ?? null;
    const imagesJson = JSON.stringify(images || []);
    const stmt = db.prepare(`
      INSERT INTO listings (
        id, title, description, price, original_price, category_id, condition, location,
        location_latitude, location_longitude, images, vehicle_details, attributes, seller_id, expires_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '+30 days'))
    `);
    stmt.run(
      id,
      title,
      description,
      price || null,
      original_price || null,
      category_id || null,
      condition,
      location,
      latitude,
      longitude,
      imagesJson,
      vehicle_details ? JSON.stringify(vehicle_details) : null,
      attributes ? JSON.stringify(attributes) : null,
      seller_id
    );
    return this.findById(id);
  }

  static update(id, updates, sellerId) {
    const normalizedUpdates = { ...updates };
    const hasLocation = Object.prototype.hasOwnProperty.call(normalizedUpdates, 'location');
    const hasLatitude = normalizedUpdates.location_latitude !== undefined && normalizedUpdates.location_latitude !== null;
    const hasLongitude = normalizedUpdates.location_longitude !== undefined && normalizedUpdates.location_longitude !== null;
    if (hasLocation && !(hasLatitude && hasLongitude)) {
      const centroid = getLegacyLocalityCentroid(normalizedUpdates.location);
      if (centroid) {
        normalizedUpdates.location_latitude = centroid.latitude;
        normalizedUpdates.location_longitude = centroid.longitude;
      }
    }

    // Track price reduction: if price is being reduced, store current price as original_price
    if (Object.prototype.hasOwnProperty.call(normalizedUpdates, 'price')) {
      const currentListing = this.findById(id);
      const newPrice = normalizedUpdates.price;
      if (currentListing && currentListing.price !== null && newPrice !== null && newPrice < currentListing.price) {
        // Price is being reduced - store current price as original_price
        normalizedUpdates.original_price = currentListing.price;
      } else if (currentListing && newPrice !== null && (currentListing.price === null || newPrice >= currentListing.price)) {
        // Price increased or was null - clear original_price
        normalizedUpdates.original_price = null;
      }
    }

    const fields = [];
    const values = [];
    for (const [key, value] of Object.entries(normalizedUpdates)) {
      if (key === 'images') {
        fields.push('images = ?');
        values.push(JSON.stringify(value));
      } else if (key === 'vehicle_details') {
        fields.push('vehicle_details = ?');
        values.push(value ? JSON.stringify(value) : null);
      } else if (key === 'attributes') {
        fields.push('attributes = ?');
        values.push(value ? JSON.stringify(value) : null);
      } else if (key !== 'id' && key !== 'seller_id' && key !== 'status') {
        fields.push(`${key} = ?`);
        values.push(value);
      }
    }
    if (fields.length === 0) return null;
    values.push(id, sellerId);
    const stmt = db.prepare(`UPDATE listings SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND seller_id = ?`);
    stmt.run(...values);
    return this.findById(id);
  }

  static delete(id, sellerId) {
    const stmt = db.prepare('DELETE FROM listings WHERE id = ? AND seller_id = ?');
    return stmt.run(id, sellerId);
  }

  static async findBySeller(sellerId, { page = 1, limit = 20, publicView = false } = {}) {
    const publicVisibilityFilter = publicView
      ? "AND l.status NOT IN ('removed', 'unavailable', 'expired', 'deleted') AND COALESCE(u.is_suspended, 0) = 0"
      : '';
    const listings = await db.prepare(`
      SELECT l.*, u.trusted_seller as seller_verified,
             c.name as category_name, c.slug as category_slug,
             parent.name as parent_category_name, parent.slug as parent_category_slug
      FROM listings l
      JOIN users u ON u.id = l.seller_id
      LEFT JOIN categories c ON l.category_id = c.id
      LEFT JOIN categories parent ON c.parent_id = parent.id
      WHERE l.seller_id = ? AND l.status != 'deleted' ${publicVisibilityFilter}
      ORDER BY l.created_at DESC
      LIMIT ? OFFSET ?
    `).all(sellerId, parseInt(limit, 10), (parseInt(page, 10) - 1) * parseInt(limit, 10));
    return listings.map((listing) => this.parseImages(listing));
  }

  static findRecent(limit = 10) {
    return db.sync.prepare(`
      SELECT l.*, u.name as seller_name, u.location as seller_location,
             c.name as category_name, c.slug as category_slug,
             parent.name as parent_category_name, parent.slug as parent_category_slug
      FROM listings l
      JOIN users u ON l.seller_id = u.id
      LEFT JOIN categories c ON l.category_id = c.id
      LEFT JOIN categories parent ON c.parent_id = parent.id
      WHERE l.status = 'active' AND COALESCE(u.is_suspended, 0) = 0
      ORDER BY l.created_at DESC
      LIMIT ?
    `).all(limit)
      .map((listing) => this.parseImages(listing));
  }
}

module.exports = Listing;