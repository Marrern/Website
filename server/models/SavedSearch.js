const db = require('../config/database');
const { v4: uuidv4 } = require('uuid');
const Category = require('./Category');
const Listing = require('./Listing');

function distanceKm(latitudeA, longitudeA, latitudeB, longitudeB) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(latitudeB - latitudeA);
  const longitudeDelta = radians(longitudeB - longitudeA);
  const value = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(latitudeA)) * Math.cos(radians(latitudeB))
    * Math.sin(longitudeDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

class SavedSearch {
  static createTable() {
    db.sync.prepare(`
      CREATE TABLE IF NOT EXISTS saved_searches (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        filters TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        UNIQUE (user_id, name)
      )
    `).run();
    db.sync.prepare('CREATE INDEX IF NOT EXISTS idx_saved_searches_user ON saved_searches(user_id, created_at DESC)').run();
  }

  static findByUser(userId) {
    return db.sync.prepare(`
      SELECT id, name, filters, created_at
      FROM saved_searches
      WHERE user_id = ?
      ORDER BY created_at DESC
    `).all(userId).map((savedSearch) => ({
      ...savedSearch,
      filters: JSON.parse(savedSearch.filters),
    }));
  }

  static create(userId, name, filters) {
    const id = uuidv4();
    db.sync.prepare(`
      INSERT INTO saved_searches (id, user_id, name, filters)
      VALUES (?, ?, ?, ?)
    `).run(id, userId, name, JSON.stringify(filters));
    return this.findById(id, userId);
  }

  static findById(id, userId) {
    const savedSearch = db.sync.prepare(`
      SELECT id, name, filters, created_at
      FROM saved_searches
      WHERE id = ? AND user_id = ?
    `).get(id, userId);
    return savedSearch ? { ...savedSearch, filters: JSON.parse(savedSearch.filters) } : null;
  }

  static remove(id, userId) {
    return db.sync.prepare('DELETE FROM saved_searches WHERE id = ? AND user_id = ?').run(id, userId);
  }

  static findMatchingListing(listing) {
    const savedSearches = db.sync.prepare('SELECT id, user_id, name, filters FROM saved_searches').all();
    return savedSearches.filter((savedSearch) => {
      if (savedSearch.user_id === listing.seller_id) return false;
      const filters = JSON.parse(savedSearch.filters);
      const query = filters.q?.trim().toLowerCase();
      if (query && !`${listing.title || ''} ${listing.description || ''}`.toLowerCase().includes(query)) return false;

      const categoryKey = filters.subcategory || filters.category;
      if (categoryKey) {
        const category = Category.findById(categoryKey) || Category.findBySlug(categoryKey);
        if (!category) return false;
        const acceptedIds = category.parent_id
          ? [category.id]
          : [category.id, ...Category.findSubcategories(category.id).map((child) => child.id)];
        if (!acceptedIds.includes(listing.category_id)) return false;
      }

      if (filters.minPrice !== undefined && (listing.price === null || listing.price < Number(filters.minPrice))) return false;
      if (filters.maxPrice !== undefined && (listing.price === null || listing.price > Number(filters.maxPrice))) return false;

      if (filters.island) {
        const isGozo = String(listing.location || '').toLowerCase().includes('gozo')
          || (listing.location_latitude >= 36.0 && listing.location_latitude <= 36.12
            && listing.location_longitude >= 14.14 && listing.location_longitude <= 14.32);
        if ((filters.island === 'gozo') !== isGozo) return false;
      }

      if (filters.location && !filters.radius
        && !String(listing.location || '').toLowerCase().includes(filters.location.toLowerCase())) return false;

      if (filters.radius) {
        const center = filters.latitude && filters.longitude
          ? { latitude: Number(filters.latitude), longitude: Number(filters.longitude) }
          : Listing.resolveLocalityCoordinates(filters.location);
        const coordinates = listing.location_latitude !== null && listing.location_longitude !== null
          ? { latitude: listing.location_latitude, longitude: listing.location_longitude }
          : Listing.resolveLocalityCoordinates(listing.location);
        if (!center || !coordinates
          || distanceKm(center.latitude, center.longitude, coordinates.latitude, coordinates.longitude) > Number(filters.radius)) {
          return false;
        }
      }

      return true;
    }).map((savedSearch) => ({
      id: savedSearch.id,
      user_id: savedSearch.user_id,
      name: savedSearch.name,
    }));
  }
}

module.exports = SavedSearch;
