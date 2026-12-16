const db = require('../config/database');
const Category = require('../models/Category');
const User = require('../models/User');
const Listing = require('../models/Listing');
const Message = require('../models/Message');

const locations = [
  'Sliema', 'Valletta', 'St Julian’s', 'Mosta', 'Msida',
  'Birkirkara', 'Rabat', 'Mellieħa', 'Żabbar', 'Victoria, Gozo',
];

const demoUsers = Array.from({ length: 20 }, (_, index) => {
  const number = String(index + 1).padStart(2, '0');
  return {
    id: `demo-user-${number}`,
    name: `Demo User ${number}`,
    email: `demo.user${number}@example.test`,
    password: 'DemoOnly-123!',
    phone: `+356 7900 ${String(index + 1).padStart(4, '0')}`,
    location: `${locations[index % locations.length]}, Malta`,
  };
});

const listingGroups = [
  {
    category: 'property',
    subcategories: ['apartments-rent', 'short-lets', 'apartments-buy', 'houses-rent', 'apartments-rent', 'houses-buy', 'apartments-buy'],
    condition: 'like_new',
    image: '/images/listings/property.jpg',
    description: 'Well-presented property in a convenient location, ready for its next owner or tenant.',
    listings: [
      ['Bright 2-bedroom apartment in Sliema', 250000],
      ['Modern studio near Valletta waterfront', 1250],
      ['Seafront maisonette with terrace', 385000],
      ['Townhouse with garden in Mosta', 315000],
      ['One-bedroom apartment in Msida', 185000],
      ['Farmhouse with courtyard in Gozo', 420000],
      ['Penthouse with open views in St Julian’s', 460000],
    ],
  },
  {
    category: 'cars-vehicles',
    subcategories: ['cars', 'cars', 'cars', 'cars', 'motorcycles-scooters', 'cars', 'boats-watercraft'],
    vehicle_details: [
      { make: 'Toyota', model: 'Yaris', year: 2018, mileage_km: 79000, fuel_type: 'petrol', transmission: 'manual', body_type: 'hatchback', engine_cc: 998, power_hp: 69, drivetrain: 'front_wheel', color: 'White', doors: 5, seats: 5, owners: 2, registration_year: 2018, vrt_valid_until: '2026-10-31', service_history: 'full' },
      { make: 'Honda', model: 'Jazz', year: 2019, mileage_km: 64000, fuel_type: 'petrol', transmission: 'automatic', body_type: 'hatchback', engine_cc: 1318, power_hp: 102, drivetrain: 'front_wheel', color: 'Grey', doors: 5, seats: 5, owners: 1, registration_year: 2019, vrt_valid_until: '2027-03-31', service_history: 'full' },
      { make: 'Volkswagen', model: 'Golf', year: 2017, mileage_km: 92000, fuel_type: 'diesel', transmission: 'manual', body_type: 'hatchback', engine_cc: 1598, power_hp: 110, drivetrain: 'front_wheel', color: 'Black', doors: 5, seats: 5, owners: 2, registration_year: 2017, vrt_valid_until: '2026-12-31', service_history: 'partial' },
      { make: 'Peugeot', model: '208', year: 2020, mileage_km: 48000, fuel_type: 'petrol', transmission: 'manual', body_type: 'hatchback', engine_cc: 1199, power_hp: 75, drivetrain: 'front_wheel', color: 'Blue', doors: 5, seats: 5, owners: 1, registration_year: 2020, vrt_valid_until: '2027-01-31', service_history: 'full' },
      null,
      { make: 'Nissan', model: 'Qashqai', year: 2018, mileage_km: 78000, fuel_type: 'petrol', transmission: 'automatic', body_type: 'suv', engine_cc: 1332, power_hp: 140, drivetrain: 'front_wheel', color: 'Silver', doors: 5, seats: 5, owners: 2, registration_year: 2018, vrt_valid_until: '2026-11-30', service_history: 'partial' },
      null,
    ],
    condition: 'used',
    image: '/images/listings/cars/toyota-yaris.jpg',
    images: [
      '/images/listings/cars/toyota-yaris.jpg',
      '/images/listings/cars/honda-jazz.jpg',
      '/images/listings/cars/volkswagen-golf.jpg',
      '/images/listings/cars/peugeot-208.jpg',
      '/images/listings/cars/vespa-primavera.jpg',
      '/images/listings/cars/nissan-qashqai.jpg',
      '/images/listings/cars/fishing-boat.jpg',
    ],
    description: 'Clean, well-maintained vehicle with a recent service and viewing available in Malta.',
    listings: [
      ['Toyota Yaris 2018, full service history', 8500],
      ['Honda Jazz 2019, low mileage', 11200],
      ['Volkswagen Golf 2017, great condition', 13900],
      ['Peugeot 208 2020, economical drive', 12500],
      ['Vespa Primavera 150, 2021', 3900],
      ['Nissan Qashqai 2018, family SUV', 17800],
      ['Small fishing boat with trailer', 7200],
    ],
  },
  {
    category: 'electronics',
    subcategories: ['mobile-phones', 'computers-tablets', 'tv-audio', 'gaming', 'cameras', 'computers-tablets', 'tv-audio'],
    condition: 'used',
    image: '/images/listings/electronics.jpg',
    description: 'Tested and working well. Happy to arrange a local collection or demonstration.',
    listings: [
      ['iPhone 13 Pro 256GB, excellent condition', 550],
      ['MacBook Air M2, 16GB memory', 1150],
      ['Samsung 55-inch 4K Smart TV', 420],
      ['PlayStation 5 with two controllers', 430],
      ['Canon mirrorless camera with lens', 790],
      ['iPad Air with keyboard case', 520],
      ['Noise-cancelling wireless headphones', 145],
    ],
  },
  {
    category: 'home-garden',
    subcategories: ['furniture', 'furniture', 'home-appliances', 'garden-outdoor', 'furniture', 'garden-outdoor', 'furniture'],
    condition: 'used',
    image: '/images/listings/home-garden.jpg',
    description: 'From a smoke-free home and in good condition. Collection can be arranged locally.',
    listings: [
      ['Solid wood dining table with four chairs', 280],
      ['Two-seat sofa in neutral fabric', 350],
      ['Washing machine, recently serviced', 190],
      ['Outdoor patio set with cushions', 240],
      ['Oak bookshelf, six shelves', 95],
      ['Large ceramic plant pots, set of three', 45],
      ['Queen bed frame with storage drawers', 320],
    ],
  },
  {
    category: 'fashion',
    subcategories: ['bags-accessories', 'womens-clothing', 'shoes', 'mens-clothing', 'bags-accessories', 'mens-clothing'],
    condition: 'like_new',
    image: '/images/listings/fashion.jpg',
    description: 'Gently worn and carefully stored. Message for measurements or additional details.',
    listings: [
      ['Leather crossbody bag, barely used', 75],
      ['Summer dress, size medium', 28],
      ['Running shoes, size 39', 42],
      ['Wool coat, size large', 95],
      ['Classic sunglasses with case', 55],
      ['Formal suit, size 50', 110],
    ],
  },
  {
    category: 'jobs',
    subcategories: ['hospitality-jobs', 'full-time-jobs', 'remote-tech-jobs', 'part-time-jobs', 'full-time-jobs'],
    condition: 'new',
    image: '/images/listings/jobs.jpg',
    description: 'Local opportunity in Malta. The listed amount is an indicative monthly salary; contact the advertiser for details.',
    listings: [
      ['Part-time barista for a Valletta cafe', 1200],
      ['Customer support representative, hybrid', 1900],
      ['Junior graphic designer, full-time', 2100],
      ['Weekend retail assistant in Sliema', 950],
      ['Experienced accounts clerk', 2300],
    ],
  },
  {
    category: 'services',
    subcategories: ['home-maintenance', 'home-maintenance', 'home-maintenance', 'tutoring', 'cleaning-services'],
    condition: 'new',
    image: '/images/listings/services.jpg',
    description: 'Friendly local professional serving households across Malta. Contact for availability and a quote.',
    listings: [
      ['Air-conditioning cleaning and servicing', 45],
      ['Home painting and touch-up service', 120],
      ['Furniture assembly and small repairs', 35],
      ['Private maths tutoring for secondary students', 25],
      ['Garden maintenance and hedge trimming', 50],
    ],
  },
  {
    category: 'hobbies-sports',
    subcategories: ['cycling', 'musical-instruments', 'fitness-equipment', 'outdoor-camping', 'musical-instruments', 'collectibles'],
    condition: 'used',
    image: '/images/listings/hobbies.jpg',
    description: 'A great find for a local hobbyist. Everything is in good working order and ready to collect.',
    listings: [
      ['Road bicycle, aluminium frame, size M', 480],
      ['Acoustic guitar with padded case', 150],
      ['Adjustable dumbbell set for home gym', 95],
      ['Stand-up paddleboard with pump', 260],
      ['Beginner digital piano with stand', 320],
      ['Board game collection, 12 titles', 85],
    ],
  },
];

async function runSeed() {
  User.createTable();
  Category.createTable();
  Listing.createTable();
  Message.createTable();
  await Category.ensureDefaults();

  const roots = await Category.findAll();
  const nestedCategories = await Promise.all(roots.map((category) => Category.findSubcategories(category.id)));
  const categories = roots.flatMap((category, index) => [category, ...nestedCategories[index]]);
  const categoriesBySlug = new Map(categories.map((category) => [category.slug, category]));
  const missingCategories = listingGroups.flatMap((group) => [
    group.category,
    ...group.subcategories,
  ]).filter((slug) => !categoriesBySlug.has(slug));
  if (missingCategories.length > 0) {
    throw new Error(`Missing categories: ${missingCategories.join(', ')}`);
  }

  const users = demoUsers.map((demoUser) => (
    User.findByEmail(demoUser.email) || User.create(demoUser)
  ));

  let listingNumber = 0;
  for (const group of listingGroups) {
    for (const [index, [title, price]] of group.listings.entries()) {
      listingNumber += 1;
      const id = `demo-listing-${String(listingNumber).padStart(2, '0')}`;
      const subcategory = categoriesBySlug.get(group.subcategories[index]);
      const image = group.images?.[index] || group.image;
      const vehicleDetails = group.vehicle_details?.[index] || null;
      const existingListing = Listing.findById(id);
      if (existingListing) {
        const updates = {};
        if (existingListing.category_id !== subcategory.id) {
          updates.category_id = subcategory.id;
        }
        if (JSON.stringify(existingListing.images || []) !== JSON.stringify([image])) {
          updates.images = [image];
        }
        if (vehicleDetails && JSON.stringify(existingListing.vehicle_details || {}) !== JSON.stringify(vehicleDetails)) {
          updates.vehicle_details = vehicleDetails;
        }
        if (Object.keys(updates).length > 0) {
          Listing.update(id, updates, existingListing.seller_id);
        }
        continue;
      }
      const seller = users[(listingNumber - 1) % users.length];
      Listing.create({
        id,
        title,
        description: group.description,
        price,
        category_id: subcategory.id,
        vehicle_details: vehicleDetails,
        condition: group.condition,
        location: `${locations[(listingNumber - 1) % locations.length]}, Malta`,
        images: [image],
        seller_id: seller.id,
      });
    }
  }

  const userCount = db.sync.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  const listingCount = db.sync.prepare('SELECT COUNT(*) AS count FROM listings').get().count;
  console.log(`Database now contains ${userCount} users and ${listingCount} listings.`);
  console.log('Demo logins created by this script use password: DemoOnly-123!');
}

runSeed().catch((error) => {
  console.error('Demo seed failed:', error);
  process.exitCode = 1;
});
