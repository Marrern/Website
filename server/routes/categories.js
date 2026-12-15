const express = require('express');
const router = express.Router();
const Category = require('../models/Category');

// Get all categories
router.get('/', (req, res) => {
  try {
    const categories = Category.findAll().map((category) => ({
      ...category,
      subcategories: Category.findSubcategories(category.id),
    }));
    res.json({ categories });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get a category, its parent (if any), and the relevant subcategories
router.get('/:slug', (req, res) => {
  try {
    const category = Category.findById(req.params.slug) || Category.findBySlug(req.params.slug);
    if (!category) {
      return res.status(404).json({ message: 'Category not found' });
    }

    const roots = Category.findAll();
    const parentCategory = category.parent_id
      ? roots.find((root) => root.id === category.parent_id)
      : null;
    const subcategories = Category.findSubcategories(parentCategory?.id || category.id);
    const categoryWithCount = category.parent_id
      ? subcategories.find((subcategory) => subcategory.id === category.id)
      : roots.find((root) => root.id === category.id);

    res.json({ category: categoryWithCount || category, parentCategory, subcategories });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;