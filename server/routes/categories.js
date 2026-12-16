const express = require('express');
const router = express.Router();
require('../middleware/wrapAsyncRoutes')(router);
const Category = require('../models/Category');
const jobsRouter = require('./jobs');

// Get all categories
router.get('/', async (req, res) => {
  try {
    const roots = await Category.findAll();
    const jobCounts = jobsRouter.getCategoryCounts();
    const categories = await Promise.all(roots.map(async (category) => {
      const subcategories = await Category.findSubcategories(category.id);
      if (category.slug === 'jobs') {
        subcategories.forEach((subcategory) => {
          subcategory.listing_count = Number(subcategory.listing_count || 0) + (jobCounts[subcategory.slug] || 0);
        });
        category.listing_count = Number(category.listing_count || 0) + Object.values(jobCounts).reduce((sum, count) => sum + count, 0);
      }
      return { ...category, subcategories };
    }));
    res.json({ categories });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get a category, its parent (if any), and the relevant subcategories
router.get('/:slug', async (req, res) => {
  try {
    const category = await Category.findById(req.params.slug) || await Category.findBySlug(req.params.slug);
    if (!category) {
      return res.status(404).json({ message: 'Category not found' });
    }

    const roots = await Category.findAll();
    const jobCounts = jobsRouter.getCategoryCounts();
    const parentCategory = category.parent_id
      ? roots.find((root) => root.id === category.parent_id)
      : null;
    const subcategories = await Category.findSubcategories(parentCategory?.id || category.id);
    if ((parentCategory?.slug || category.slug) === 'jobs') {
      subcategories.forEach((subcategory) => {
        subcategory.listing_count = Number(subcategory.listing_count || 0) + (jobCounts[subcategory.slug] || 0);
      });
    }
    const categoryWithCount = category.parent_id
      ? subcategories.find((subcategory) => subcategory.id === category.id)
      : roots.find((root) => root.id === category.id);
    if ((parentCategory?.slug || category.slug) === 'jobs') {
      if (categoryWithCount?.slug === 'jobs') {
        categoryWithCount.listing_count = Number(categoryWithCount.listing_count || 0) + Object.values(jobCounts).reduce((sum, count) => sum + count, 0);
      }
    }

    res.json({ category: categoryWithCount || category, parentCategory, subcategories });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;