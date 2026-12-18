const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'suq-sales-api-test-'));
process.env.DATABASE_PATH = path.join(temporaryDirectory, 'test.sqlite');
process.env.JWT_SECRET = 'isolated-sales-api-test-secret';
process.env.ADMIN_EMAILS = 'admin@example.test';
process.env.OWNER_EMAILS = 'owner@example.test';

const app = require('../server');
const db = require('../config/database');
const User = require('../models/User');
const Listing = require('../models/Listing');
const Message = require('../models/Message');
const processListingLifecycle = require('../services/listingLifecycle');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../middleware/auth');

let server;
let baseUrl;
const buyerToken = jwt.sign({ userId: 'buyer', email: 'buyer@example.test' }, JWT_SECRET);
const sellerToken = jwt.sign({ userId: 'seller', email: 'seller@example.test' }, JWT_SECRET);
const adminToken = jwt.sign({ userId: 'admin', email: 'admin@example.test' }, JWT_SECRET);
const ownerToken = jwt.sign({ userId: 'owner', email: 'owner@example.test' }, JWT_SECRET);

before(async () => {
  await app.initializeDatabase();
  User.create({ id: 'buyer', name: 'Buyer', email: 'buyer@example.test', password: 'secret', phone: null, location: 'Malta' });
  User.create({ id: 'seller', name: 'Seller', email: 'seller@example.test', password: 'secret', phone: null, location: 'Malta' });
  User.create({ id: 'admin', name: 'Admin', email: 'admin@example.test', password: 'secret', phone: null, location: 'Malta' });
  User.create({ id: 'owner', name: 'Owner', email: 'owner@example.test', password: 'secret', phone: null, location: 'Malta' });
  Listing.create({
    id: 'listing',
    title: 'Desk',
    description: 'A desk',
    price: 100,
    category_id: null,
    condition: 'used',
    location: 'Malta',
    images: [],
    seller_id: 'seller',
  });
  Message.createConversation('listing', 'buyer', 'seller');
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  db.close();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  delete process.env.DATABASE_PATH;
  delete process.env.JWT_SECRET;
  delete process.env.ADMIN_EMAILS;
  delete process.env.OWNER_EMAILS;
});

const request = async (route, token, options = {}) => {
  const response = await fetch(`${baseUrl}${route}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  return { status: response.status, body: await response.json() };
};

test('popular listing sort ranks active listings by view count', async () => {
  Listing.create({
    id: 'popular-listing',
    title: 'Popular table',
    description: 'A popular table',
    price: 80,
    category_id: null,
    condition: 'used',
    location: 'Malta',
    images: [],
    seller_id: 'seller',
  });
  db.sync.prepare('UPDATE listings SET views = ? WHERE id = ?').run(12, 'popular-listing');
  db.sync.prepare('UPDATE listings SET views = ? WHERE id = ?').run(4, 'listing');

  const response = await request('/listings?sort=popular&limit=2');
  assert.equal(response.status, 200);
  assert.equal(response.body.listings[0].id, 'popular-listing');
  assert.equal(response.body.listings[1].id, 'listing');
});

test('listing search filters by locality, island, and distance radius', async () => {
  const places = [
    { id: 'valletta-listing', location: 'Valletta, Malta', latitude: 35.8992, longitude: 14.5141 },
    { id: 'sliema-listing', location: 'Sliema, Malta', latitude: 35.9122, longitude: 14.5011 },
    { id: 'gozo-listing', location: 'Victoria, Gozo, Malta', latitude: 36.0441, longitude: 14.239 },
  ];
  places.forEach(({ id, location, latitude, longitude }) => {
    Listing.create({
      id,
      title: id,
      description: '',
      price: 10,
      condition: 'used',
      location,
      location_latitude: latitude,
      location_longitude: longitude,
      images: [],
      seller_id: 'seller',
    });
  });
  Listing.create({
    id: 'legacy-sliema-listing',
    title: 'Older Sliema listing',
    description: '',
    price: 10,
    condition: 'used',
    location: 'Sliema, Malta',
    images: [],
    seller_id: 'seller',
  });

  const locality = await request('/listings?location=Valletta');
  assert.deepEqual(locality.body.listings.map((item) => item.id), ['valletta-listing']);

  const gozo = await request('/listings?island=gozo');
  assert.deepEqual(gozo.body.listings.map((item) => item.id), ['gozo-listing']);

  const malta = await request('/listings?island=malta');
  assert.equal(malta.body.listings.some((item) => item.id === 'gozo-listing'), false);

  const nearby = await request('/listings?location=Valletta&latitude=35.8992&longitude=14.5141&radius=5');
  assert.deepEqual(
    new Set(nearby.body.listings.map((item) => item.id)),
    new Set(['valletta-listing', 'sliema-listing', 'legacy-sliema-listing'])
  );
  assert.equal(nearby.body.pagination.total, 3);

  const typedLocalityRadius = await request('/listings?location=Sliema&radius=5');
  assert.equal(typedLocalityRadius.status, 200);
  assert.deepEqual(
    new Set(typedLocalityRadius.body.listings.map((item) => item.id)),
    new Set(['valletta-listing', 'sliema-listing', 'legacy-sliema-listing'])
  );
  assert.equal(typedLocalityRadius.body.listings.find((item) => item.id === 'sliema-listing').distance_km, 0);

  const unknownLocality = await request('/listings?location=Atlantis&radius=5');
  assert.equal(unknownLocality.status, 400);
  assert.equal(unknownLocality.body.code, 'DISTANCE_LOCALITY_NOT_RECOGNIZED');

  const punctuatedLocality = await request('/listings?location=St.%20Julian%27s&radius=5');
  assert.equal(punctuatedLocality.status, 200);

  const missingOrigin = await request('/listings?radius=5');
  assert.equal(missingOrigin.status, 400);
});

test('listing search filters by category and price, and validates price ranges', async () => {
  Listing.create({
    id: 'phone-search-result',
    title: 'Phone',
    description: 'Mobile phone',
    price: 250,
    category_id: 'mobile-phones',
    condition: 'used',
    location: 'Malta',
    images: [],
    seller_id: 'seller',
  });
  Listing.create({
    id: 'car-search-result',
    title: 'Car',
    description: 'Used car',
    price: 2500,
    category_id: 'cars',
    condition: 'used',
    location: 'Malta',
    images: [],
    seller_id: 'seller',
  });
  Listing.create({
    id: 'budget-phone-search-result',
    title: 'Budget phone',
    description: 'Another mobile phone',
    price: 220,
    category_id: 'mobile-phones',
    condition: 'used',
    location: 'Malta',
    images: [],
    seller_id: 'seller',
  });

  const parentCategory = await request('/listings?category=electronics&minPrice=200&maxPrice=300&sort=price_asc');
  assert.equal(parentCategory.status, 200);
  assert.deepEqual(
    parentCategory.body.listings.map((item) => item.id),
    ['budget-phone-search-result', 'phone-search-result']
  );

  const subcategory = await request('/listings?category=mobile-phones&sort=price_desc');
  assert.equal(subcategory.status, 200);
  assert.deepEqual(
    subcategory.body.listings.map((item) => item.id),
    ['phone-search-result', 'budget-phone-search-result']
  );

  const invalidRange = await request('/listings?minPrice=300&maxPrice=200');
  assert.equal(invalidRange.status, 400);
  assert.equal(invalidRange.body.code, 'INVALID_PRICE_RANGE');

  const invalidPrice = await request('/listings?minPrice=-1');
  assert.equal(invalidPrice.status, 400);
});

test('authenticated users can save, list, and remove their own favourite listings', async () => {
  const unauthenticated = await request('/users/favorites');
  assert.equal(unauthenticated.status, 401);

  const saved = await request('/users/favorites/listing', buyerToken, { method: 'POST' });
  assert.equal(saved.status, 201);
  assert.equal(saved.body.favorite, true);

  const duplicate = await request('/users/favorites/listing', buyerToken, { method: 'POST' });
  assert.equal(duplicate.status, 200);

  const buyerFavorites = await request('/users/favorites', buyerToken);
  assert.equal(buyerFavorites.status, 200);
  assert.deepEqual(buyerFavorites.body.favorites.map((listing) => listing.id), ['listing']);

  const sellerFavorites = await request('/users/favorites', sellerToken);
  assert.deepEqual(sellerFavorites.body.favorites, []);

  const removed = await request('/users/favorites/listing', buyerToken, { method: 'DELETE' });
  assert.equal(removed.status, 200);
  assert.equal(removed.body.favorite, false);
  const emptyFavorites = await request('/users/favorites', buyerToken);
  assert.deepEqual(emptyFavorites.body.favorites, []);
});

test('users can save, list, and remove validated searches', async () => {
  const saved = await request('/users/saved-searches', buyerToken, {
    method: 'POST',
    body: JSON.stringify({
      name: 'Phones in Sliema',
      filters: { q: 'phone', location: 'Sliema', radius: 10, category: 'electronics', minPrice: 20 },
    }),
  });
  assert.equal(saved.status, 201);
  assert.equal(saved.body.savedSearch.filters.q, 'phone');
  assert.equal(saved.body.savedSearch.filters.radius, '10');

  const duplicateName = await request('/users/saved-searches', buyerToken, {
    method: 'POST',
    body: JSON.stringify({ name: 'Phones in Sliema', filters: {} }),
  });
  assert.equal(duplicateName.status, 409);

  const invalidFilter = await request('/users/saved-searches', buyerToken, {
    method: 'POST',
    body: JSON.stringify({ name: 'Bad filter', filters: { status: 'removed' } }),
  });
  assert.equal(invalidFilter.status, 400);

  const anotherUsersSearch = await request(`/users/saved-searches/${saved.body.savedSearch.id}`, sellerToken, { method: 'DELETE' });
  assert.equal(anotherUsersSearch.status, 404);
  const list = await request('/users/saved-searches', buyerToken);
  assert.equal(list.status, 200);
  assert.equal(list.body.savedSearches.length, 1);
  const removed = await request(`/users/saved-searches/${saved.body.savedSearch.id}`, buyerToken, { method: 'DELETE' });
  assert.equal(removed.status, 200);
});

test('saved-search matches, price drops, and private user notification access work', async () => {
  assert.equal((await request('/users/notifications')).status, 401);
  const savedSearch = await request('/users/saved-searches', buyerToken, {
    method: 'POST',
    body: JSON.stringify({
      name: 'Phone match notification',
      filters: { q: 'Phone notification fixture', location: 'Sliema', minPrice: 100 },
    }),
  });
  assert.equal(savedSearch.status, 201);

  const created = await request('/listings', sellerToken, {
    method: 'POST',
    body: JSON.stringify({
      title: 'Phone notification fixture',
      description: 'Notification test item',
      price: 200,
      category_id: 'mobile-phones',
      condition: 'used',
      location: 'Sliema, Malta',
      images: [],
    }),
  });
  assert.equal(created.status, 201);
  const listingId = created.body.listing.id;

  const savedMatch = await request('/users/notifications', buyerToken);
  const matchNotification = savedMatch.body.notifications.find((item) => item.type === 'saved_search_match');
  assert.ok(matchNotification);
  assert.equal(matchNotification.data.search_name, 'Phone match notification');
  assert.equal(matchNotification.target_id, listingId);

  const favorite = await request(`/users/favorites/${listingId}`, buyerToken, { method: 'POST' });
  assert.equal(favorite.status, 201);
  const priceDrop = await request(`/listings/${listingId}`, sellerToken, {
    method: 'PUT',
    body: JSON.stringify({ price: 150 }),
  });
  assert.equal(priceDrop.status, 200);
  const afterPriceDrop = await request('/users/notifications', buyerToken);
  const priceDropNotification = afterPriceDrop.body.notifications.find((item) => item.type === 'favorite_price_drop');
  assert.ok(priceDropNotification);
  assert.equal(priceDropNotification.data.old_price, 200);
  assert.equal(priceDropNotification.data.new_price, 150);

  const privateNotification = matchNotification;
  const forbiddenRead = await request(`/users/notifications/${privateNotification.id}/read`, sellerToken, { method: 'PATCH' });
  assert.equal(forbiddenRead.status, 404);
  const marked = await request(`/users/notifications/${privateNotification.id}/read`, buyerToken, { method: 'PATCH' });
  assert.ok(marked.body.notification.read_at);
  const markAll = await request('/users/notifications/read-all', buyerToken, { method: 'PATCH' });
  assert.equal(markAll.body.unreadCount, 0);
});

test('listing lifecycle sends expiry notices, renews within grace, and hides expired listings', async () => {
  Listing.create({
    id: 'expiring-listing',
    title: 'Expiring fixture',
    description: '',
    price: 40,
    category_id: null,
    condition: 'used',
    location: 'Malta',
    images: [],
    seller_id: 'seller',
  });
  db.sync.prepare("UPDATE listings SET expires_at = datetime('now', '+2 days') WHERE id = ?").run('expiring-listing');
  processListingLifecycle();
  const sellerNotifications = await request('/users/notifications', sellerToken);
  assert.ok(sellerNotifications.body.notifications.some((item) => (
    item.type === 'listing_expiring' && item.target_id === 'expiring-listing'
  )));

  const renewed = await request('/listings/expiring-listing/renew', sellerToken, { method: 'POST' });
  assert.equal(renewed.status, 200);
  assert.equal(renewed.body.listing.status, 'active');
  assert.ok(new Date(renewed.body.listing.expires_at).getTime() > Date.now() + 29 * 24 * 60 * 60 * 1000);

  Listing.create({
    id: 'expired-in-grace',
    title: 'Expired but renewable',
    description: '',
    price: 30,
    category_id: null,
    condition: 'used',
    location: 'Malta',
    images: [],
    seller_id: 'seller',
  });
  db.sync.prepare("UPDATE listings SET expires_at = datetime('now', '-1 day') WHERE id = ?").run('expired-in-grace');
  processListingLifecycle();
  assert.equal(db.sync.prepare('SELECT status FROM listings WHERE id = ?').get('expired-in-grace').status, 'expired');
  assert.equal((await request('/listings/expired-in-grace')).status, 404);
  const renewedExpired = await request('/listings/expired-in-grace/renew', sellerToken, { method: 'POST' });
  assert.equal(renewedExpired.status, 200);
  assert.equal(renewedExpired.body.listing.status, 'active');

  Listing.create({
    id: 'past-renewal-window',
    title: 'No longer renewable',
    description: '',
    price: 30,
    category_id: null,
    condition: 'used',
    location: 'Malta',
    images: [],
    seller_id: 'seller',
  });
  db.sync.prepare("UPDATE listings SET expires_at = datetime('now', '-4 days') WHERE id = ?").run('past-renewal-window');
  processListingLifecycle();
  assert.equal(db.sync.prepare('SELECT status FROM listings WHERE id = ?').get('past-renewal-window').status, 'deleted');
  assert.equal((await request('/listings/past-renewal-window/renew', sellerToken, { method: 'POST' })).status, 410);
  const myListings = await request('/listings/user/my-listings', sellerToken);
  assert.equal(myListings.body.listings.some((item) => item.id === 'past-renewal-window'), false);
});

test('sellers can mark listings sold or unavailable and restore availability', async () => {
  Listing.create({
    id: 'seller-status-listing',
    title: 'Seller status fixture',
    description: '',
    price: 30,
    category_id: null,
    condition: 'used',
    location: 'Malta',
    images: [],
    seller_id: 'seller',
  });

  const denied = await request('/listings/seller-status-listing/status', buyerToken, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'unavailable' }),
  });
  assert.equal(denied.status, 403);

  const unavailable = await request('/listings/seller-status-listing/status', sellerToken, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'unavailable' }),
  });
  assert.equal(unavailable.status, 200);
  assert.equal(unavailable.body.listing.status, 'unavailable');
  assert.equal((await request('/listings/seller-status-listing')).status, 404);

  const available = await request('/listings/seller-status-listing/status', sellerToken, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'active' }),
  });
  assert.equal(available.body.listing.status, 'active');

  const sold = await request('/listings/seller-status-listing/status', sellerToken, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'sold' }),
  });
  assert.equal(sold.body.listing.status, 'sold');
});

test('authenticated users can report listings and admins can moderate reports', async () => {
  Listing.create({
    id: 'reported-listing',
    title: 'Questionable phone',
    description: 'Please inspect this post',
    price: 25,
    category_id: null,
    condition: 'used',
    location: 'Sliema',
    images: [],
    seller_id: 'seller',
  });

  const ownReport = await request('/listings/listing/report', sellerToken, {
    method: 'POST',
    body: JSON.stringify({ reason: 'other' }),
  });
  assert.equal(ownReport.status, 403);

  const report = await request('/listings/reported-listing/report', buyerToken, {
    method: 'POST',
    body: JSON.stringify({ reason: 'suspected_scam', details: 'Seller asks for off-platform payment.' }),
  });
  assert.equal(report.status, 201);

  const duplicate = await request('/listings/reported-listing/report', buyerToken, {
    method: 'POST',
    body: JSON.stringify({ reason: 'other' }),
  });
  assert.equal(duplicate.status, 409);

  const forbidden = await request('/admin/reports', buyerToken);
  assert.equal(forbidden.status, 403);

  const reports = await request('/admin/reports', adminToken);
  assert.equal(reports.status, 200);
  assert.equal(reports.body.reports[0].listing_id, 'reported-listing');

  const removed = await request(`/admin/reports/${report.body.report.id}`, adminToken, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'remove_listing', note: 'Listing appears to request unsafe payment.' }),
  });
  assert.equal(removed.status, 200);
  assert.equal(removed.body.report.status, 'actioned');
  const hiddenListing = await request('/listings/reported-listing');
  assert.equal(hiddenListing.status, 404);
  const pendingReports = await request('/admin/reports', adminToken);
  assert.equal(pendingReports.body.reports.length, 0);

  const actionedHistory = await request('/admin/reports?status=actioned', adminToken);
  assert.equal(actionedHistory.status, 200);
  assert.equal(actionedHistory.body.reports[0].id, report.body.report.id);
  assert.equal(actionedHistory.body.reports[0].moderator_name, 'Admin');
  assert.equal(actionedHistory.body.reports[0].moderator_note, 'Listing appears to request unsafe payment.');

  Listing.create({
    id: 'dismissed-listing',
    title: 'Reviewed listing',
    description: '',
    price: 20,
    category_id: null,
    condition: 'used',
    location: 'Malta',
    images: [],
    seller_id: 'seller',
  });
  const dismissedReport = await request('/listings/dismissed-listing/report', buyerToken, {
    method: 'POST',
    body: JSON.stringify({ reason: 'duplicate' }),
  });
  const dismissed = await request(`/admin/reports/${dismissedReport.body.report.id}`, adminToken, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'dismiss', note: 'Reviewed and found acceptable.' }),
  });
  assert.equal(dismissed.status, 200);
  const dismissedHistory = await request('/admin/reports?status=dismissed', adminToken);
  assert.equal(dismissedHistory.body.reports[0].id, dismissedReport.body.report.id);
  assert.equal(dismissedHistory.body.reports[0].moderator_name, 'Admin');
});

test('admins can review audit events and read report and change notifications', async () => {
  assert.equal((await request('/admin/audit-log')).status, 401);
  assert.equal((await request('/admin/notifications', buyerToken)).status, 403);

  const audit = await request('/admin/audit-log', adminToken);
  assert.equal(audit.status, 200);
  assert.ok(audit.body.entries.some((entry) => entry.action === 'listing.reported'));
  assert.ok(audit.body.entries.some((entry) => entry.action === 'remove_listing'));

  const initialNotifications = await request('/admin/notifications', adminToken);
  assert.equal(initialNotifications.status, 200);
  assert.ok(initialNotifications.body.notifications.some((item) => item.type === 'report'));

  const markAll = await request('/admin/notifications/read-all', adminToken, { method: 'PATCH' });
  assert.equal(markAll.status, 200);
  assert.equal(markAll.body.unreadCount, 0);

  const profileUpdate = await request('/users/profile', buyerToken, {
    method: 'PUT',
    body: JSON.stringify({ bio: 'A profile change for audit coverage.' }),
  });
  assert.equal(profileUpdate.status, 200);

  const updatedAudit = await request('/admin/audit-log', adminToken);
  assert.ok(updatedAudit.body.entries.some((entry) => (
    entry.action === 'profile.updated' && entry.actor_id === 'buyer'
  )));
  const updatedNotifications = await request('/admin/notifications', adminToken);
  const newestUnread = updatedNotifications.body.notifications.find((item) => !item.read_at);
  assert.ok(newestUnread);
  assert.equal(newestUnread.type, 'audit');

  const marked = await request(`/admin/notifications/${newestUnread.id}/read`, adminToken, { method: 'PATCH' });
  assert.ok(marked.body.notification.read_at);
  const afterRead = await request('/admin/notifications', adminToken);
  assert.equal(afterRead.body.unreadCount, 0);
});

test('admins can remove and restore listings with a reason', async () => {
  Listing.create({
    id: 'admin-moderated-listing',
    title: 'Admin moderation target',
    description: '',
    price: 40,
    category_id: null,
    condition: 'used',
    location: 'Malta',
    images: [],
    seller_id: 'seller',
  });

  const removed = await request('/admin/listings/admin-moderated-listing', adminToken, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'removed', reason: 'Listing violates marketplace rules.' }),
  });
  assert.equal(removed.status, 200);
  assert.equal(removed.body.listing.status, 'removed');
  assert.equal((await request('/listings/admin-moderated-listing')).status, 404);

  const restored = await request('/admin/listings/admin-moderated-listing', adminToken, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'active', reason: 'Listing reviewed and approved.' }),
  });
  assert.equal(restored.status, 200);
  assert.equal(restored.body.listing.status, 'active');
  assert.equal((await request('/listings/admin-moderated-listing')).status, 200);

  const noReason = await request('/admin/listings/admin-moderated-listing', adminToken, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'removed' }),
  });
  assert.equal(noReason.status, 400);
});

test('only owners can grant or revoke administrator access', async () => {
  User.create({
    id: 'role-target',
    name: 'Role Target',
    email: 'role-target@example.test',
    password: 'secret',
    phone: null,
    location: 'Malta',
  });
  const targetToken = jwt.sign({ userId: 'role-target', email: 'role-target@example.test' }, JWT_SECRET);

  const regularAdminDenied = await request('/admin/users/role-target/role', adminToken, {
    method: 'PATCH',
    body: JSON.stringify({ is_admin: true, reason: 'Assist with marketplace safety.' }),
  });
  assert.equal(regularAdminDenied.status, 403);

  const promoted = await request('/admin/users/role-target/role', ownerToken, {
    method: 'PATCH',
    body: JSON.stringify({ is_admin: true, reason: 'Assist with marketplace safety.' }),
  });
  assert.equal(promoted.status, 200);
  assert.equal(promoted.body.user.is_admin, true);

  const currentUser = await request('/auth/me', targetToken);
  assert.equal(currentUser.status, 200);
  assert.equal(currentUser.body.user.is_admin, 1);
  assert.equal(currentUser.body.user.is_owner, 0);

  const newAdminAccess = await request('/admin/reports', targetToken);
  assert.equal(newAdminAccess.status, 200);

  const demoted = await request('/admin/users/role-target/role', ownerToken, {
    method: 'PATCH',
    body: JSON.stringify({ is_admin: false, reason: 'Temporary moderation access ended.' }),
  });
  assert.equal(demoted.status, 200);

  const revokedAccess = await request('/admin/reports', targetToken);
  assert.equal(revokedAccess.status, 403);
});

test('admins can suspend and restore users; suspended users lose access and listings are hidden', async () => {
  User.create({
    id: 'moderated-user',
    name: 'Moderated User',
    email: 'moderated@example.test',
    password: 'secret',
    phone: null,
    location: 'Malta',
  });
  const moderatedUserToken = jwt.sign({ userId: 'moderated-user', email: 'moderated@example.test' }, JWT_SECRET);
  Listing.create({
    id: 'moderated-user-listing',
    title: 'Visible until suspension',
    description: '',
    price: 30,
    category_id: null,
    condition: 'used',
    location: 'Malta',
    images: [],
    seller_id: 'moderated-user',
  });

  const before = await request('/listings?search=Visible%20until%20suspension');
  assert.equal(before.body.pagination.total, 1);

  const denied = await request('/admin/users/moderated-user', buyerToken, {
    method: 'PATCH',
    body: JSON.stringify({ suspended: true, reason: 'Repeated abuse' }),
  });
  assert.equal(denied.status, 403);

  const suspended = await request('/admin/users/moderated-user', adminToken, {
    method: 'PATCH',
    body: JSON.stringify({ suspended: true, reason: 'Repeated abuse reports' }),
  });
  assert.equal(suspended.status, 200);
  assert.equal(suspended.body.user.is_suspended, true);

  const suspendedAccess = await request('/users/favorites', moderatedUserToken);
  assert.equal(suspendedAccess.status, 403);
  assert.equal(suspendedAccess.body.code, 'ACCOUNT_SUSPENDED');
  const hidden = await request('/listings?search=Visible%20until%20suspension');
  assert.equal(hidden.body.pagination.total, 0);

  const restored = await request('/admin/users/moderated-user', adminToken, {
    method: 'PATCH',
    body: JSON.stringify({ suspended: false, reason: 'Appeal accepted' }),
  });
  assert.equal(restored.status, 200);
  assert.equal(restored.body.user.is_suspended, false);
  const visibleAgain = await request('/listings?search=Visible%20until%20suspension');
  assert.equal(visibleAgain.body.pagination.total, 1);
});

test('authenticated chat API accepts plain text with a null attachment and text with an image', async () => {
  const plainText = await request('/messages', buyerToken, {
    method: 'POST',
    body: JSON.stringify({
      listing_id: 'listing',
      receiver_id: 'seller',
      content: 'Plain text sent from the chat composer',
      attachment_url: null,
    }),
  });
  assert.equal(plainText.status, 201);
  assert.equal(plainText.body.message.content, 'Plain text sent from the chat composer');
  assert.equal(plainText.body.message.attachment_url, null);

  const imageWithText = await request('/messages', buyerToken, {
    method: 'POST',
    body: JSON.stringify({
      listing_id: 'listing',
      receiver_id: 'seller',
      content: 'Text sent together with an image',
      attachment_url: 'data:image/png;base64,aGVsbG8=',
    }),
  });
  assert.equal(imageWithText.status, 201);
  assert.equal(imageWithText.body.message.content, 'Text sent together with an image');
  assert.equal(imageWithText.body.message.attachment_url, 'data:image/png;base64,aGVsbG8=');
});

test('authenticated chat API enforces the full sale and review sequence', async () => {
  const privateContent = 'A private negotiation message';
  const sentMessage = await request('/messages', buyerToken, {
    method: 'POST',
    body: JSON.stringify({
      listing_id: 'listing',
      receiver_id: 'seller',
      content: privateContent,
    }),
  });
  assert.equal(sentMessage.status, 201);
  const messageAudit = await request('/admin/audit-log', adminToken);
  const sentMessageEvent = messageAudit.body.entries.find((entry) => entry.action === 'message.sent');
  assert.ok(sentMessageEvent);
  assert.equal(sentMessageEvent.summary.includes(privateContent), false);
  const sellerMessageNotifications = await request('/users/notifications', sellerToken);
  assert.ok(sellerMessageNotifications.body.notifications.some((item) => item.type === 'message'));
  assert.equal(JSON.stringify(sellerMessageNotifications.body).includes(privateContent), false);

  const invalidOffer = await request('/messages/conversation/listing/offers', buyerToken, {
    method: 'POST',
    body: JSON.stringify({ amount: 0 }),
  });
  assert.equal(invalidOffer.status, 400);

  const offerResponse = await request('/messages/conversation/listing/offers', buyerToken, {
    method: 'POST',
    body: JSON.stringify({ amount: '75.50' }),
  });
  assert.equal(offerResponse.status, 201);
  assert.equal(offerResponse.body.offer.amount, 75.5);
  const sellerOfferNotifications = await request('/users/notifications', sellerToken);
  const offerNotification = sellerOfferNotifications.body.notifications.find((item) => item.type === 'offer');
  assert.ok(offerNotification);
  assert.equal(offerNotification.data.amount, 75.5);
  const duplicateOffer = await request('/messages/conversation/listing/offers', buyerToken, {
    method: 'POST',
    body: JSON.stringify({ amount: 80 }),
  });
  assert.equal(duplicateOffer.status, 409);

  const unauthorizedWithdraw = await request(`/messages/offers/${offerResponse.body.offer.id}`, sellerToken, { method: 'DELETE' });
  assert.equal(unauthorizedWithdraw.status, 403);
  const withdrawnOffer = await request(`/messages/offers/${offerResponse.body.offer.id}`, buyerToken, { method: 'DELETE' });
  assert.equal(withdrawnOffer.status, 200);
  assert.equal(withdrawnOffer.body.withdrawn, true);
  const withdrawnAgain = await request(`/messages/offers/${offerResponse.body.offer.id}`, buyerToken, { method: 'DELETE' });
  assert.equal(withdrawnAgain.status, 404);
  const replacementOffer = await request('/messages/conversation/listing/offers', buyerToken, {
    method: 'POST',
    body: JSON.stringify({ amount: '76.00' }),
  });
  assert.equal(replacementOffer.status, 201);

  const unauthorizedAccept = await request(`/messages/offers/${replacementOffer.body.offer.id}/respond`, buyerToken, {
    method: 'PUT',
    body: JSON.stringify({ action: 'accept' }),
  });
  assert.equal(unauthorizedAccept.status, 403);

  const acceptResponse = await request(`/messages/offers/${replacementOffer.body.offer.id}/respond`, sellerToken, {
    method: 'PUT',
    body: JSON.stringify({ action: 'accept' }),
  });
  assert.equal(acceptResponse.status, 200);
  const saleId = acceptResponse.body.sale.id;

  const sellerConfirm = await request(`/messages/sales/${saleId}/confirm`, sellerToken, { method: 'PUT' });
  assert.equal(sellerConfirm.body.sale.status, 'awaiting_confirmation');
  const prematureReview = await request(`/messages/sales/${saleId}/reviews`, buyerToken, {
    method: 'POST',
    body: JSON.stringify({ rating: 5, comment: 'Too early' }),
  });
  assert.equal(prematureReview.status, 409);

  const buyerConfirm = await request(`/messages/sales/${saleId}/confirm`, buyerToken, { method: 'PUT' });
  assert.equal(buyerConfirm.body.sale.status, 'completed');
  assert.equal(db.sync.prepare('SELECT status FROM listings WHERE id = ?').get('listing').status, 'sold');
  const editSoldListing = await request('/listings/listing', sellerToken, {
    method: 'PUT',
    body: JSON.stringify({ title: 'Edited after sale' }),
  });
  assert.equal(editSoldListing.status, 409);

  const buyerReviewFirst = await request(`/messages/sales/${saleId}/reviews`, buyerToken, {
    method: 'POST',
    body: JSON.stringify({ rating: 4, comment: 'Good sale' }),
  });
  assert.equal(buyerReviewFirst.status, 409);

  const sellerReview = await request(`/messages/sales/${saleId}/reviews`, sellerToken, {
    method: 'POST',
    body: JSON.stringify({ rating: 5, comment: 'Great buyer' }),
  });
  assert.equal(sellerReview.status, 201);
  const buyerReview = await request(`/messages/sales/${saleId}/reviews`, buyerToken, {
    method: 'POST',
    body: JSON.stringify({ rating: 4, comment: 'Good sale' }),
  });
  assert.equal(buyerReview.status, 201);

  const sellerProfile = await request('/users/seller');
  assert.equal(sellerProfile.status, 200);
  assert.equal(sellerProfile.body.user.rating, 4);
  assert.equal(sellerProfile.body.user.review_count, 1);
  assert.equal(sellerProfile.body.reviews[0].reviewer_name, 'Buyer');

  const duplicateReview = await request(`/messages/sales/${saleId}/reviews`, sellerToken, {
    method: 'POST',
    body: JSON.stringify({ rating: 5, comment: 'Duplicate' }),
  });
  assert.equal(duplicateReview.status, 409);
});


test('buyer or seller can cancel an awaiting sale with a reason and release the listing', async () => {
  Listing.create({
    id: 'listing-cancel-test',
    title: 'Lamp',
    description: 'A lamp',
    price: 40,
    category_id: null,
    condition: 'used',
    location: 'Malta',
    images: [],
    seller_id: 'seller',
  });
  await Message.createConversation('listing-cancel-test', 'buyer', 'seller');
  const offer = await request('/messages/conversation/listing-cancel-test/offers', buyerToken, {
    method: 'POST',
    body: JSON.stringify({ amount: 35 }),
  });
  assert.equal(offer.status, 201);
  const accepted = await request(`/messages/offers/${offer.body.offer.id}/respond`, sellerToken, {
    method: 'PUT',
    body: JSON.stringify({ action: 'accept' }),
  });
  assert.equal(accepted.status, 200);
  const saleId = accepted.body.sale.id;

  const invalidReason = await request(`/messages/sales/${saleId}/cancel`, buyerToken, {
    method: 'PUT',
    body: JSON.stringify({ reason: 'not_a_reason' }),
  });
  assert.equal(invalidReason.status, 400);

  const buyerCannotSelectBuyerOnlyReason = await request(`/messages/sales/${saleId}/cancel`, buyerToken, {
    method: 'PUT',
    body: JSON.stringify({ reason: 'buyer_no_show' }),
  });
  assert.equal(buyerCannotSelectBuyerOnlyReason.status, 403);

  const sellerCannotSelectSellerOnlyReason = await request(`/messages/sales/${saleId}/cancel`, sellerToken, {
    method: 'PUT',
    body: JSON.stringify({ reason: 'seller_no_show' }),
  });
  assert.equal(sellerCannotSelectSellerOnlyReason.status, 403);

  const cancelled = await request(`/messages/sales/${saleId}/cancel`, buyerToken, {
    method: 'PUT',
    body: JSON.stringify({ reason: 'seller_no_show' }),
  });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.sale.status, 'cancelled');
  assert.equal(cancelled.body.sale.cancellation_reason, 'seller_no_show');
  assert.equal(cancelled.body.sale.cancelled_by, 'buyer');
  assert.equal(db.sync.prepare('SELECT status FROM listings WHERE id = ?').get('listing-cancel-test').status, 'active');

  const completedCannotBeCancelled = await request(`/messages/sales/${saleId}/cancel`, sellerToken, {
    method: 'PUT',
    body: JSON.stringify({ reason: 'other', details: 'Changed plans' }),
  });
  assert.equal(completedCannotBeCancelled.status, 409);

  const sellerNotifications = await request('/users/notifications', sellerToken);
  assert.ok(sellerNotifications.body.notifications.some((item) => item.type === 'sale_cancelled'));
});
