const express = require('express');
const router = express.Router();
require('../middleware/wrapAsyncRoutes')(router);
const { body, validationResult } = require('express-validator');
const Listing = require('../models/Listing');
const ListingReport = require('../models/ListingReport');
const Category = require('../models/Category');
const User = require('../models/User');
const Favorite = require('../models/Favorite');
const SavedSearch = require('../models/SavedSearch');
const UserNotification = require('../models/UserNotification');
const AuditLog = require('../models/AuditLog');
const auditLogMiddleware = require('../middleware/auditLog');
const db = require('../config/database');
const runTransaction = require('../services/runTransaction');
const listingAttributeFields = require('../../shared/listingAttributes.json');
const { authMiddleware } = require('../middleware/auth');
const { migrateImageList } = require('../services/mediaStorage');

const vehicleDetailEnums = {
  fuel_type: ['petrol', 'diesel', 'hybrid', 'plug_in_hybrid', 'electric', 'lpg', 'other'],
  transmission: ['manual', 'automatic'],
  body_type: ['hatchback', 'saloon', 'estate', 'suv', 'coupe', 'convertible', 'van', 'other'],
  drivetrain: ['front_wheel', 'rear_wheel', 'all_wheel', 'four_wheel', 'other'],
  service_history: ['full', 'partial', 'none', 'unknown'],
};

function normalizeVehicleDetails(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Add the required vehicle details.' };
  }

  const details = {};
  const errors = [];
  const currentYear = new Date().getFullYear() + 1;
  const textFields = { make: 80, model: 80, trim: 80, color: 40 };
  const numberFields = {
    year: { min: 1950, max: currentYear, required: true },
    mileage_km: { min: 0, max: 2000000, required: true },
    engine_cc: { min: 0, max: 10000 },
    power_hp: { min: 0, max: 2000 },
    doors: { min: 2, max: 5 },
    seats: { min: 1, max: 9 },
    owners: { min: 1, max: 100 },
    registration_year: { min: 1950, max: currentYear },
  };

  Object.entries(textFields).forEach(([field, maxLength]) => {
    if (input[field] === undefined || input[field] === null || input[field] === '') return;
    if (typeof input[field] !== 'string') {
      errors.push(`${field} must be text.`);
      return;
    }
    const value = input[field].trim();
    if (value.length > maxLength) {
      errors.push(`${field} must be ${maxLength} characters or fewer.`);
      return;
    }
    details[field] = value;
  });

  Object.entries(numberFields).forEach(([field, rules]) => {
    const rawValue = input[field];
    if (rawValue === undefined || rawValue === null || rawValue === '') {
      if (rules.required) errors.push(`${field} is required.`);
      return;
    }
    const value = Number(rawValue);
    if (!Number.isInteger(value) || value < rules.min || value > rules.max) {
      errors.push(`${field} must be a whole number between ${rules.min} and ${rules.max}.`);
      return;
    }
    details[field] = value;
  });

  Object.entries(vehicleDetailEnums).forEach(([field, options]) => {
    const value = input[field];
    if ((value === undefined || value === null || value === '') && field !== 'fuel_type' && field !== 'transmission' && field !== 'body_type') return;
    if (!options.includes(value)) {
      errors.push(`${field} has an invalid value.`);
      return;
    }
    details[field] = value;
  });

  ['make', 'model'].forEach((field) => {
    if (!details[field]) errors.push(`${field} is required.`);
  });

  if (input.vrt_valid_until) {
    const date = new Date(`${input.vrt_valid_until}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.vrt_valid_until) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== input.vrt_valid_until) {
      errors.push('VRT valid-until date must be a valid date.');
    } else {
      details.vrt_valid_until = input.vrt_valid_until;
    }
  }

  return errors.length > 0 ? { error: errors.join(' ') } : { details };
}

function normalizeLocationCoordinates(latitudeInput, longitudeInput) {
  const hasLatitude = latitudeInput !== undefined && latitudeInput !== null && latitudeInput !== '';
  const hasLongitude = longitudeInput !== undefined && longitudeInput !== null && longitudeInput !== '';
  if (!hasLatitude && !hasLongitude) return { coordinates: null };
  if (!hasLatitude || !hasLongitude) {
    return { error: 'Choose a location with valid map coordinates.' };
  }

  const latitude = Number(latitudeInput);
  const longitude = Number(longitudeInput);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return { error: 'Choose a location with valid map coordinates.' };
  }

  return { coordinates: { latitude, longitude } };
}

function normalizeOptionalPrice(input, label) {
  if (input === undefined || input === '') return { value: undefined };
  const value = Number(input);
  if (!Number.isFinite(value) || value < 0) {
    return { error: `${label} must be a non-negative number.` };
  }
  return { value };
}

async function getListingAttributeCategory(category) {
  if (listingAttributeFields[category.slug]) return category.slug;
  const parent = category.parent_id ? await Category.findById(category.parent_id) : null;
  return parent?.slug || category.slug;
}

function normalizeListingAttributes(input, categorySlug) {
  if (input === undefined || input === null) return { attributes: null };
  if (typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Listing details must be an object.' };
  }

  const fields = listingAttributeFields[categorySlug] || [];
  const fieldsByName = new Map(fields.map((field) => [field.name, field]));
  const attributes = {};
  const errors = [];

  Object.entries(input).forEach(([name, rawValue]) => {
    const field = fieldsByName.get(name);
    if (!field) {
      errors.push(`${name} is not a supported detail for this category.`);
      return;
    }
    if (rawValue === undefined || rawValue === null || rawValue === '') return;

    if (field.type === 'text') {
      if (typeof rawValue !== 'string') {
        errors.push(`${field.label} must be text.`);
        return;
      }
      const value = rawValue.trim();
      if (value.length > field.maxLength) {
        errors.push(`${field.label} must be ${field.maxLength} characters or fewer.`);
        return;
      }
      if (value) attributes[name] = value;
      return;
    }

    if (field.type === 'number') {
      if (!['string', 'number'].includes(typeof rawValue) || (typeof rawValue === 'string' && !rawValue.trim())) {
        errors.push(`${field.label} must be a valid number.`);
        return;
      }
      const value = Number(rawValue);
      const max = field.max ?? (name === 'year' ? new Date().getFullYear() + 1 : Number.MAX_SAFE_INTEGER);
      if (!Number.isFinite(value) || value < field.min || value > max
        || (field.step === 1 && !Number.isInteger(value))) {
        errors.push(`${field.label} must be a valid number between ${field.min} and ${max}.`);
        return;
      }
      attributes[name] = value;
      return;
    }

    if (field.type === 'select') {
      if (!field.options.some((option) => option.value === rawValue)) {
        errors.push(`Choose a valid ${field.label.toLowerCase()}.`);
        return;
      }
      attributes[name] = rawValue;
      return;
    }

    if (field.type === 'date') {
      if (typeof rawValue !== 'string') {
        errors.push(`${field.label} must be a valid date.`);
        return;
      }
      const date = new Date(`${rawValue}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(rawValue)
        || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== rawValue) {
        errors.push(`${field.label} must be a valid date.`);
        return;
      }
      attributes[name] = rawValue;
    }
  });

  return errors.length > 0
    ? { error: errors.join(' ') }
    : { attributes: Object.keys(attributes).length > 0 ? attributes : null };
}

// Get all listings with filters
router.get('/', async (req, res) => {
  try {
    const {
      page,
      limit,
      category,
      search,
      minPrice,
      maxPrice,
      location,
      sort,
      island,
      radius: radiusInput,
      latitude: latitudeInput,
      longitude: longitudeInput,
    } = req.query;
    const selectedIsland = typeof island === 'string' ? island.toLowerCase() : '';
    if (selectedIsland && !['malta', 'gozo'].includes(selectedIsland)) {
      return res.status(400).json({ message: 'Choose Malta or Gozo for the island filter.' });
    }

    const minPriceResult = normalizeOptionalPrice(minPrice, 'Minimum price');
    const maxPriceResult = normalizeOptionalPrice(maxPrice, 'Maximum price');
    if (minPriceResult.error || maxPriceResult.error) {
      return res.status(400).json({ message: minPriceResult.error || maxPriceResult.error });
    }
    if (minPriceResult.value !== undefined && maxPriceResult.value !== undefined
      && minPriceResult.value > maxPriceResult.value) {
      return res.status(400).json({ code: 'INVALID_PRICE_RANGE', message: 'Minimum price cannot exceed maximum price.' });
    }

    const radius = radiusInput === undefined || radiusInput === '' ? undefined : Number(radiusInput);
    if (radius !== undefined && (!Number.isFinite(radius) || radius < 1 || radius > 200)) {
      return res.status(400).json({ message: 'Distance must be between 1 and 200 kilometres.' });
    }
    const coordinateResult = normalizeLocationCoordinates(latitudeInput, longitudeInput);
    if (coordinateResult.error) {
      return res.status(400).json({ message: coordinateResult.error });
    }
    let coordinates = coordinateResult.coordinates;
    if (radius && !coordinates) {
      const localityCoordinates = Listing.resolveLocalityCoordinates(location);
      if (!localityCoordinates) {
        return res.status(400).json({
          code: 'DISTANCE_LOCALITY_NOT_RECOGNIZED',
          message: 'Choose a map suggestion to filter distance from this locality.',
        });
      }
      coordinates = localityCoordinates;
    }

    const categoryRecord = category ? (await Category.findById(category) || await Category.findBySlug(category)) : null;
    const categoryIds = categoryRecord
      ? categoryRecord.parent_id
        ? [categoryRecord.id]
        : [categoryRecord.id, ...(await Category.findSubcategories(categoryRecord.id)).map((subcategory) => subcategory.id)]
      : category;
    const sortOrders = {
      newest: 'created_at DESC',
      price_asc: 'price ASC, created_at DESC',
      price_desc: 'price DESC, created_at DESC',
      popular: 'views DESC, created_at DESC',
      distance: radius ? 'distance_km ASC, views DESC, created_at DESC' : 'views DESC, created_at DESC',
    };
    const sortOrder = sortOrders[sort] || sortOrders.newest;
    const filters = {
      page,
      limit,
      category: categoryIds,
      search,
      minPrice: minPriceResult.value,
      maxPrice: maxPriceResult.value,
      location,
      island: selectedIsland || undefined,
      latitude: coordinates?.latitude,
      longitude: coordinates?.longitude,
      radius,
    };
    const [listings, total] = await Promise.all([
      Listing.findAll({ ...filters, sort: sortOrder }),
      Listing.count(filters),
    ]);

    res.json({
      listings,
      pagination: {
        page: parseInt(page) || 1,
        limit: parseInt(limit) || 20,
        total,
        pages: Math.ceil(total / (parseInt(limit) || 20))
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get recent listings
router.get('/recent', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const listings = await Listing.findRecent(limit);
    res.json({ listings });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

router.post('/:id/report', authMiddleware, auditLogMiddleware, async (req, res) => {
  const allowedReasons = ['suspected_scam', 'prohibited_item', 'misleading', 'duplicate', 'other'];
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const { reason, details } = body;
  if (!allowedReasons.includes(reason)) {
    return res.status(400).json({ message: 'Choose a valid reason for this report.' });
  }
  if (details !== undefined && (typeof details !== 'string' || details.trim().length > 1000)) {
    return res.status(400).json({ message: 'Report details must be 1,000 characters or fewer.' });
  }

  const listing = await Listing.findById(req.params.id);
  if (!listing || listing.status !== 'active' || listing.seller_suspended) {
    return res.status(404).json({ message: 'This listing is not available to report.' });
  }
  if (listing.seller_id === req.user.id) {
    return res.status(403).json({ message: 'You cannot report your own listing.' });
  }

  try {
    const report = await runTransaction(async () => {
      const createdReport = await ListingReport.create({
        listingId: listing.id,
        reporterId: req.user.id,
        reason,
        details: details?.trim(),
      });
      await AuditLog.record({
        actorId: req.user.id,
        action: 'listing.reported',
        targetType: 'report',
        targetId: createdReport.id,
        summary: 'A listing was reported',
        notificationType: 'report',
      });
      return createdReport;
    });
    return res.status(201).json({ report: { id: report.id, status: report.status } });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' || error.code === '23505') {
      return res.status(409).json({ code: 'REPORT_ALREADY_EXISTS', message: 'You have already reported this listing.' });
    }
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.patch('/:id/status', authMiddleware, auditLogMiddleware, async (req, res) => {
  const { status } = req.body || {};
  if (!['active', 'sold', 'unavailable'].includes(status)) {
    return res.status(400).json({ message: 'Choose active, sold, or unavailable.' });
  }
  try {
    const listing = await Listing.findById(req.params.id);
    if (!listing) return res.status(404).json({ message: 'Listing not found.' });
    if (listing.seller_id !== req.user.id) return res.status(403).json({ message: 'You can only change your own listings.' });

    const openSale = await db.prepare("SELECT id FROM sales WHERE listing_id = ? AND status = 'awaiting_confirmation'").get(listing.id);
    if (openSale) {
      return res.status(409).json({ message: 'Complete or cancel the purchase in progress before changing this listing.' });
    }

    const updated = await Listing.setSellerStatus(listing.id, req.user.id, status);
    if (!updated) {
      return res.status(409).json({ message: 'This listing cannot be changed to that status.' });
    }
    return res.json({ listing: updated });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

router.post('/:id/renew', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const listing = await Listing.findById(req.params.id);
    if (!listing) return res.status(404).json({ message: 'Listing not found.' });
    if (listing.seller_id !== req.user.id) return res.status(403).json({ message: 'You can only renew your own listings.' });
    if (listing.status === 'deleted'
      || (listing.expires_at && new Date(listing.expires_at).getTime() <= Date.now() - 3 * 24 * 60 * 60 * 1000)) {
      return res.status(410).json({ message: 'The renewal period has ended. Create a new listing instead.' });
    }

    const renewed = await Listing.renew(listing.id, req.user.id);
    if (!renewed) {
      return res.status(409).json({ message: 'This listing can only be renewed during the three-day renewal window.' });
    }
    return res.json({ listing: renewed });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Server error' });
  }
});

// Get single listing
router.get('/:id', async (req, res) => {
  try {
    const listing = await Listing.findById(req.params.id);
    if (!listing || ['removed', 'unavailable', 'expired', 'deleted'].includes(listing.status) || listing.seller_suspended) {
      return res.status(404).json({ message: 'Listing not found' });
    }
    await Listing.incrementViews(req.params.id);
    res.json({ listing });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Create listing
router.post('/', authMiddleware, auditLogMiddleware, [
  body('title').trim().notEmpty().withMessage('Title is required'),
  body('description').optional().trim(),
  body('price').optional().isNumeric().withMessage('Price must be a number'),
  body('category_id').trim().notEmpty().withMessage('Choose a subcategory'),
  body('condition').optional().isIn(['new', 'like_new', 'used', 'for_parts']).withMessage('Invalid condition'),
  body('location').optional().trim(),
  body('location_latitude').optional({ nullable: true }).isFloat({ min: -90, max: 90 }).withMessage('Location latitude is invalid.'),
  body('location_longitude').optional({ nullable: true }).isFloat({ min: -180, max: 180 }).withMessage('Location longitude is invalid.'),
  body('images').optional().isArray(),
  body('vehicle_details').optional({ nullable: true }).isObject().withMessage('Vehicle details must be an object'),
  body('attributes').optional({ nullable: true }).isObject().withMessage('Listing details must be an object')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const coordinateResult = normalizeLocationCoordinates(
      req.body.location_latitude,
      req.body.location_longitude
    );
    if (coordinateResult.error) {
      return res.status(400).json({ message: coordinateResult.error });
    }

    const category = await Category.findById(req.body.category_id);
    if (!category || (await Category.findSubcategories(category.id)).length > 0) {
      return res.status(400).json({ message: 'Choose a valid subcategory' });
    }

    let vehicleDetails = null;
    if (category.slug === 'cars') {
      const result = normalizeVehicleDetails(req.body.vehicle_details);
      if (result.error) {
        return res.status(400).json({ message: result.error });
      }
      vehicleDetails = result.details;
    }

    const attributeResult = normalizeListingAttributes(
      req.body.attributes,
      await getListingAttributeCategory(category)
    );
    if (attributeResult.error) {
      return res.status(400).json({ message: attributeResult.error });
    }

    const id = require('uuid').v4();
    const listingData = {
      id,
      title: req.body.title,
      description: req.body.description || '',
      price: req.body.price ? parseFloat(req.body.price) : null,
      category_id: req.body.category_id || null,
      condition: req.body.condition || 'used',
      location: req.body.location || 'Malta',
      location_latitude: coordinateResult.coordinates?.latitude ?? null,
      location_longitude: coordinateResult.coordinates?.longitude ?? null,
      images: await migrateImageList(req.body.images || [], req.user.id),
      vehicle_details: vehicleDetails,
      attributes: attributeResult.attributes,
      seller_id: req.user.id
    };

    const listing = await runTransaction(async () => {
      const created = await Listing.create(listingData);
      const normalizeText = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\\s+/g, ' ');
      const normalizedTitle = normalizeText(created.title);
      const duplicate = await db.prepare(`
        SELECT id, title FROM listings
        WHERE seller_id = ? AND category_id = ? AND id <> ?
          AND status IN ('active', 'pending')
          AND lower(regexp_replace(title, '[^a-zA-Z0-9]+', ' ', 'g')) = lower(?)
        ORDER BY created_at DESC LIMIT 1
      `).get(req.user.id, created.category_id, created.id, normalizedTitle);
      const suspiciousTerms = ['whatsapp only', 'telegram only', 'crypto payment', 'send deposit first', 'western union', 'gift card payment', 'bank login'];
      const combinedText = normalizeText(`${created.title} ${created.description}`);
      const matchedTerms = suspiciousTerms.filter((term) => combinedText.includes(term));
      if (duplicate) {
        await db.prepare(`
          INSERT INTO listing_risk_flags (listing_id, seller_id, risk_type, risk_score, details)
          VALUES (?, ?, 'duplicate', 90, ?)
          ON CONFLICT (listing_id, risk_type) DO NOTHING
        `).run(created.id, req.user.id, JSON.stringify({ similar_listing_id: duplicate.id, similar_title: duplicate.title }));
      }
      if (matchedTerms.length) {
        await db.prepare(`
          INSERT INTO listing_risk_flags (listing_id, seller_id, risk_type, risk_score, details)
          VALUES (?, ?, 'suspicious_content', ?, ?)
          ON CONFLICT (listing_id, risk_type) DO NOTHING
        `).run(created.id, req.user.id, Math.min(95, 55 + matchedTerms.length * 10), JSON.stringify({ matched_terms: matchedTerms }));
      }
      const matchingSearches = await SavedSearch.findMatchingListing(created);
      for (const savedSearch of matchingSearches) {
        await UserNotification.create({
          userId: savedSearch.user_id,
          type: 'saved_search_match',
          targetType: 'listing',
          targetId: created.id,
          data: { search_name: savedSearch.name, listing_title: created.title },
        });
      }
      return created;
    });
    res.status(201).json({ message: 'Listing created successfully', listing });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update listing
router.put('/:id', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const listing = await Listing.findById(req.params.id);
    if (!listing) {
      return res.status(404).json({ message: 'Listing not found' });
    }
    if (listing.seller_id !== req.user.id) {
      return res.status(403).json({ message: 'Not authorized to edit this listing' });
    }
    if (listing.status === 'sold') {
      return res.status(409).json({ message: 'Sold listings cannot be edited' });
    }
    if (listing.status === 'removed') {
      return res.status(409).json({ message: 'This listing has been removed by a moderator.' });
    }
    if (listing.status === 'expired' || listing.status === 'deleted') {
      return res.status(409).json({ message: 'Renew this listing before editing it.' });
    }

    const hasCategoryUpdate = Object.prototype.hasOwnProperty.call(req.body, 'category_id');
    const category = await Category.findById(hasCategoryUpdate ? req.body.category_id : listing.category_id);
    if (hasCategoryUpdate && (!category || (await Category.findSubcategories(category.id)).length > 0)) {
        return res.status(400).json({ message: 'Choose a valid subcategory' });
    }

    const updates = { ...req.body };
    if (Object.prototype.hasOwnProperty.call(req.body, 'images')) {
      updates.images = await migrateImageList(req.body.images || [], req.user.id);
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'location_latitude')
      || Object.prototype.hasOwnProperty.call(req.body, 'location_longitude')) {
      const coordinateResult = normalizeLocationCoordinates(
        req.body.location_latitude,
        req.body.location_longitude
      );
      if (coordinateResult.error) {
        return res.status(400).json({ message: coordinateResult.error });
      }
      updates.location_latitude = coordinateResult.coordinates?.latitude ?? null;
      updates.location_longitude = coordinateResult.coordinates?.longitude ?? null;
    } else if (Object.prototype.hasOwnProperty.call(req.body, 'location')) {
      updates.location_latitude = null;
      updates.location_longitude = null;
    }
    if (category?.slug === 'cars') {
      if (Object.prototype.hasOwnProperty.call(req.body, 'vehicle_details')
        && (!req.body.vehicle_details || typeof req.body.vehicle_details !== 'object' || Array.isArray(req.body.vehicle_details))) {
        return res.status(400).json({ message: 'Vehicle details must be an object.' });
      }
      const submittedDetails = Object.prototype.hasOwnProperty.call(req.body, 'vehicle_details')
        ? { ...(listing.vehicle_details || {}), ...req.body.vehicle_details }
        : listing.vehicle_details;
      const result = normalizeVehicleDetails(submittedDetails);
      if (result.error) {
        return res.status(400).json({ message: result.error });
      }
      updates.vehicle_details = result.details;
    } else if (hasCategoryUpdate || Object.prototype.hasOwnProperty.call(req.body, 'vehicle_details')) {
      updates.vehicle_details = null;
    }

    const hasAttributesUpdate = Object.prototype.hasOwnProperty.call(req.body, 'attributes');
    if (hasAttributesUpdate || hasCategoryUpdate) {
      const attributeResult = normalizeListingAttributes(
        hasAttributesUpdate ? req.body.attributes : null,
        category ? await getListingAttributeCategory(category) : ''
      );
      if (attributeResult.error) {
        return res.status(400).json({ message: attributeResult.error });
      }
      updates.attributes = attributeResult.attributes;
    }

    const updated = await runTransaction(async () => {
      const result = await Listing.update(req.params.id, updates, req.user.id);
      if (listing.status === 'active' && listing.price !== null && result?.price !== null
        && Number(result.price) < Number(listing.price)) {
        const favoritedUserIds = await Favorite.findUserIdsForListing(listing.id);
        for (const userId of favoritedUserIds) {
          await UserNotification.create({
            userId,
            type: 'favorite_price_drop',
            actorId: req.user.id,
            targetType: 'listing',
            targetId: listing.id,
            data: {
              listing_title: result.title,
              old_price: listing.price,
              new_price: result.price,
            },
          });
        }
      }
      return result;
    });
    res.json({ message: 'Listing updated successfully', listing: updated });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Delete listing
router.delete('/:id', authMiddleware, auditLogMiddleware, async (req, res) => {
  try {
    const listing = await Listing.findById(req.params.id);
    if (!listing) {
      return res.status(404).json({ message: 'Listing not found' });
    }
    if (listing.seller_id !== req.user.id) {
      return res.status(403).json({ message: 'Not authorized to delete this listing' });
    }
    if (listing.status === 'sold') {
      return res.status(409).json({ message: 'Sold listings are kept with their transaction history' });
    }

    await Listing.delete(req.params.id, req.user.id);
    res.json({ message: 'Listing deleted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get listings by seller
router.get('/user/my-listings', authMiddleware, async (req, res) => {
  try {
    const { page, limit } = req.query;
    const listings = await Listing.findBySeller(req.user.id, { page, limit });
    const listingIds = listings.map((listing) => listing.id);

    if (listingIds.length) {
      const placeholders = listingIds.map(() => '?').join(', ');
      const [favoriteRows, inquiryRows] = await Promise.all([
        db.prepare(`
          SELECT listing_id, COUNT(*) AS favorite_count
          FROM favorites
          WHERE listing_id IN (${placeholders})
          GROUP BY listing_id
        `).all(...listingIds),
        db.prepare(`
          SELECT listing_id, COUNT(*) AS inquiry_count
          FROM conversations
          WHERE seller_id = ? AND listing_id IN (${placeholders})
          GROUP BY listing_id
        `).all(req.user.id, ...listingIds),
      ]);
      const favoritesByListing = new Map(favoriteRows.map((row) => [row.listing_id, Number(row.favorite_count) || 0]));
      const inquiriesByListing = new Map(inquiryRows.map((row) => [row.listing_id, Number(row.inquiry_count) || 0]));
      listings.forEach((listing) => {
        listing.favorite_count = favoritesByListing.get(listing.id) || 0;
        listing.inquiry_count = inquiriesByListing.get(listing.id) || 0;
      });
    } else {
      listings.forEach((listing) => {
        listing.favorite_count = 0;
        listing.inquiry_count = 0;
      });
    }

    const overview = {
      total_listings: listings.length,
      active_listings: listings.filter((listing) => listing.status === 'active').length,
      total_views: listings.reduce((sum, listing) => sum + (Number(listing.views) || 0), 0),
      total_favorites: listings.reduce((sum, listing) => sum + listing.favorite_count, 0),
      total_inquiries: listings.reduce((sum, listing) => sum + listing.inquiry_count, 0),
    };
    res.json({ listings, overview });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;