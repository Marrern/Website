const db = require('../config/database');

class Category {
  static createTable() {
    const stmt = db.prepare(`
      CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT UNIQUE NOT NULL,
        icon TEXT,
        description TEXT,
        parent_id TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (parent_id) REFERENCES categories(id)
      )
    `);
    stmt.run();
    db.sync.prepare('CREATE INDEX IF NOT EXISTS idx_categories_parent_id ON categories(parent_id)').run();
  }

  static ensureDefaults() {
    const categories = [
      {
        slug: 'property',
        name: 'Property',
        icon: '🏠',
        description: 'Homes, rentals, commercial spaces, and land',
        subcategories: [
          ['apartments-rent', 'Apartments for Rent'],
          ['apartments-buy', 'Apartments for Sale'],
          ['houses-rent', 'Houses & Townhouses for Rent'],
          ['houses-buy', 'Houses & Townhouses for Sale'],
          ['rooms-shares', 'Rooms & Shared Housing'],
          ['commercial-rent', 'Commercial Property for Rent'],
          ['commercial-buy', 'Commercial Property for Sale'],
          ['land', 'Land & Plots'],
          ['short-lets', 'Holiday & Short Lets'],
          ['garages-parking', 'Garages & Parking'],
          ['student-housing', 'Student Housing'],
        ],
      },
      {
        slug: 'cars-vehicles',
        name: 'Cars & Vehicles',
        icon: '🚗',
        description: 'Cars, motorcycles, boats, and vehicle accessories',
        subcategories: [
          ['cars', 'Cars'],
          ['motorcycles-scooters', 'Motorcycles & Scooters'],
          ['vans-commercial', 'Vans & Commercial Vehicles'],
          ['boats-watercraft', 'Boats & Watercraft'],
          ['vehicle-parts', 'Parts & Accessories'],
          ['caravans-motorhomes', 'Caravans & Motorhomes'],
          ['classic-cars', 'Classic & Vintage Cars'],
          ['electric-hybrid', 'Electric & Hybrid Vehicles'],
          ['quads-atvs', 'Quads, ATVs & Off-Road'],
        ],
      },
      {
        slug: 'electronics',
        name: 'Electronics',
        icon: '📱',
        description: 'Phones, computers, home electronics, and gaming',
        subcategories: [
          ['mobile-phones', 'Mobile Phones'],
          ['computers-tablets', 'Computers & Tablets'],
          ['tv-audio', 'TV, Audio & Home Cinema'],
          ['cameras', 'Cameras & Photography'],
          ['gaming', 'Consoles & Gaming'],
          ['small-appliances', 'Small Appliances'],
          ['wearables', 'Wearables & Smart Devices'],
          ['components-accessories', 'Components & Accessories'],
          ['drones-robotics', 'Drones & Robotics'],
          ['smart-home', 'Smart Home & Security'],
          ['office-electronics', 'Office Electronics'],
        ],
      },
      {
        slug: 'home-garden',
        name: 'Home & Garden',
        icon: '🪑',
        description: 'Furniture, household goods, garden, and DIY',
        subcategories: [
          ['furniture', 'Furniture'],
          ['kitchen-dining', 'Kitchen & Dining'],
          ['home-appliances', 'Home Appliances'],
          ['home-decor', 'Home Decor & Lighting'],
          ['garden-outdoor', 'Garden & Outdoor'],
          ['tools-diy', 'Tools & DIY'],
          ['bedding-bath', 'Bedding & Bath'],
          ['storage-organisation', 'Storage & Organisation'],
          ['cleaning-household', 'Cleaning & Household'],
          ['plants-flowers', 'Plants & Flowers'],
          ['bbq-outdoor-cooking', 'BBQ & Outdoor Cooking'],
          ['pet-supplies', 'Pet Supplies'],
        ],
      },
      {
        slug: 'fashion',
        name: 'Fashion',
        icon: '👕',
        description: 'Clothing, footwear, bags, and accessories',
        subcategories: [
          ['womens-clothing', 'Women’s Clothing'],
          ['mens-clothing', 'Men’s Clothing'],
          ['shoes', 'Shoes'],
          ['bags-accessories', 'Bags & Accessories'],
          ['kids-clothing', 'Kids’ Clothing'],
          ['watches-jewellery', 'Watches & Jewellery'],
          ['sportswear', 'Sportswear & Activewear'],
          ['formal-wear', 'Formal & Occasion Wear'],
          ['vintage-secondhand', 'Vintage & Second-hand'],
          ['baby-clothing', 'Baby & Toddler Clothing'],
        ],
      },
      {
        slug: 'jobs',
        name: 'Jobs',
        icon: '💼',
        description: 'Employment opportunities across Malta',
        subcategories: [
          ['full-time-jobs', 'Full-time Jobs'],
          ['part-time-jobs', 'Part-time & Temporary'],
          ['hospitality-jobs', 'Hospitality & Tourism'],
          ['skilled-trades-jobs', 'Skilled Trades'],
          ['remote-tech-jobs', 'Remote & Technology'],
          ['igaming-jobs', 'iGaming Jobs'],
          ['healthcare-jobs', 'Healthcare & Nursing'],
          ['education-jobs', 'Education & Training'],
          ['finance-legal-jobs', 'Finance, Legal & Admin'],
          ['sales-marketing-jobs', 'Sales & Marketing'],
          ['customer-service-jobs', 'Customer Service'],
          ['logistics-warehouse-jobs', 'Logistics & Warehouse'],
          ['internship-graduate', 'Internships & Graduate'],
        ],
      },
      {
        slug: 'services',
        name: 'Services',
        icon: '🔧',
        description: 'Trusted local professionals and services',
        subcategories: [
          ['cleaning-services', 'Cleaning'],
          ['home-maintenance', 'Home Maintenance'],
          ['tutoring', 'Tutoring & Lessons'],
          ['beauty-wellness', 'Beauty & Wellness'],
          ['transport-moving', 'Transport & Moving'],
          ['plumbing-electrical', 'Plumbing & Electrical'],
          ['carpentry-renovation', 'Carpentry & Renovation'],
          ['photography-video', 'Photography & Videography'],
          ['legal-financial', 'Legal & Financial Services'],
          ['it-computer-repair', 'IT & Computer Repair'],
          ['event-planning', 'Event Planning & Catering'],
          ['pet-services', 'Pet Services'],
          ['fitness-training', 'Personal Training & Fitness'],
          ['translation-languages', 'Translation & Language Services'],
        ],
      },
      {
        slug: 'pets-accessories',
        name: 'Pets & Accessories',
        icon: '🐾',
        description: 'Pet supplies, accessories, and responsible rehoming',
        subcategories: [
          ['pet-adoption-rehoming', 'Pet Adoption & Rehoming'],
          ['pet-food-treats', 'Pet Food & Treats'],
          ['pet-toys-accessories', 'Toys & Accessories'],
          ['collars-leads-harnesses', 'Collars, Leads & Harnesses'],
          ['pet-beds-furniture', 'Beds & Furniture'],
          ['pet-carriers-travel', 'Carriers & Travel'],
          ['pet-grooming-care', 'Grooming & Care'],
          ['aquariums-fish-supplies', 'Aquariums & Fish Supplies'],
          ['bird-small-animal-supplies', 'Bird & Small Animal Supplies'],
        ],
      },
      {
        slug: 'baby-kids',
        name: 'Baby & Kids',
        icon: '🧸',
        description: 'Baby and children’s clothing, equipment, toys, and nursery essentials',
        subcategories: [
          ['baby-equipment', 'Baby Equipment'],
          ['prams-strollers', 'Prams & Strollers'],
          ['car-seats', 'Car Seats'],
          ['nursery-furniture', 'Nursery Furniture'],
          ['baby-toys-games', 'Baby Toys & Games'],
          ['feeding-accessories', 'Feeding & Accessories'],
          ['baby-safety', 'Baby Safety'],
          ['kids-clothing', 'Kids Clothing'],
        ],
      },
      {
        slug: 'hobbies-sports',
        name: 'Hobbies & Sports',
        icon: '⚽',
        description: 'Sport, fitness, music, outdoors, and collecting',
        subcategories: [
          ['fitness-equipment', 'Fitness Equipment'],
          ['outdoor-camping', 'Outdoor & Camping'],
          ['cycling', 'Cycling'],
          ['musical-instruments', 'Musical Instruments'],
          ['collectibles', 'Collectibles & Memorabilia'],
          ['team-sports', 'Team Sports'],
          ['water-sports', 'Water Sports'],
          ['winter-sports', 'Winter Sports'],
          ['arts-crafts', 'Arts, Crafts & Supplies'],
          ['books-comics', 'Books, Comics & Magazines'],
          ['board-games-puzzles', 'Board Games & Puzzles'],
          ['fishing-hunting', 'Fishing & Hunting'],
          ['yoga-pilates', 'Yoga & Pilates'],
          ['martial-arts', 'Martial Arts & Boxing'],
          ['dance', 'Dance & Performing Arts'],
        ],
      },
    ];

    categories.forEach((category) => {
      const { subcategories, ...categoryData } = category;
      const parent = this.findBySlug(category.slug)
        || this.create({ ...categoryData, id: category.slug });

      subcategories.forEach(([slug, name]) => {
        if (!this.findBySlug(slug)) {
          this.create({
            id: slug,
            name,
            slug,
            icon: parent.icon,
            description: `${name} in ${parent.name}`,
            parent_id: parent.id,
          });
        }
      });
    });
  }

  static findAll() {
    return db.sync.prepare(`
      SELECT c.*,
        (SELECT COUNT(*) FROM listings l
         JOIN users u ON u.id = l.seller_id
         WHERE l.status = 'active'
           AND COALESCE(u.is_suspended, 0) = 0
           AND (l.category_id = c.id OR l.category_id IN (
             SELECT child.id FROM categories child WHERE child.parent_id = c.id
           ))) AS listing_count
      FROM categories c
      WHERE c.parent_id IS NULL
      ORDER BY c.name
    `).all();
  }

  static findById(id) {
    return db.sync.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  }

  static findBySlug(slug) {
    return db.sync.prepare('SELECT * FROM categories WHERE slug = ?').get(slug);
  }

  static create(categoryData) {
    const { id, name, slug, icon, description, parent_id } = categoryData;
    const stmt = db.prepare(`
      INSERT INTO categories (id, name, slug, icon, description, parent_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    stmt.run(id, name, slug, icon, description, parent_id || null);
    return this.findById(id);
  }

  static findSubcategories(parentId) {
    return db.sync.prepare(`
      SELECT c.*,
        (SELECT COUNT(*) FROM listings l
         JOIN users u ON u.id = l.seller_id
         WHERE l.status = 'active' AND l.category_id = c.id
           AND COALESCE(u.is_suspended, 0) = 0) AS listing_count
      FROM categories c
      WHERE c.parent_id = ?
      ORDER BY c.name
    `).all(parentId);
  }

  static findParent(category) {
    return category?.parent_id ? this.findById(category.parent_id) : null;
  }
}

module.exports = Category;