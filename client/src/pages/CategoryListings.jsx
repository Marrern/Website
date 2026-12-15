import { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../services/api';
import ListingCard from '../components/ListingCard';
import { ChevronLeft } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

const CategoryListings = () => {
  const { t, categoryName, categoryDescription } = useLanguage();
  const { slug } = useParams();
  const [categoryInfo, setCategoryInfo] = useState(null);
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 1 });
  const [filters, setFilters] = useState({ minPrice: '', maxPrice: '', location: '' });
  const [sort, setSort] = useState('newest');

  useEffect(() => {
    api.get(`/categories/${slug}`)
      .then((response) => setCategoryInfo(response.data))
      .catch(() => setCategoryInfo(null));
  }, [slug]);

  useEffect(() => {
    setLoading(true);
    api.get('/listings', {
      params: {
        category: slug,
        page: pagination.page,
        limit: pagination.limit,
        minPrice: filters.minPrice || undefined,
        maxPrice: filters.maxPrice || undefined,
        location: filters.location || undefined,
        sort,
      },
    })
      .then((response) => {
        setListings(response.data.listings || []);
        setPagination((current) => ({
          ...current,
          total: response.data.pagination.total,
          pages: response.data.pagination.pages,
        }));
      })
      .catch(() => setListings([]))
      .finally(() => setLoading(false));
  }, [slug, filters.minPrice, filters.maxPrice, filters.location, pagination.page, sort]);

  const category = categoryInfo?.category;
  const parentCategory = categoryInfo?.parentCategory;
  const subcategories = categoryInfo?.subcategories || [];

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPagination((current) => ({ ...current, page: 1 }));
  };

  return (
    <div className="space-y-8">
      <header className="space-y-4">
        <div className="flex items-center gap-3">
          <Link to={parentCategory ? `/category/${parentCategory.slug}` : '/'} className="flex items-center gap-1 text-sm text-maltablue hover:underline">
            <ChevronLeft size={16} /> {parentCategory
              ? categoryName(parentCategory.slug, parentCategory.name)
              : t('category.back_home')}
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              {category?.icon || '📦'} {category
                ? categoryName(category.slug, category.name)
                : t('category.browse_listings')}
            </h1>
            <p className="text-gray-600">
              {category && categoryDescription(category.slug, category.description)}
            </p>
          </div>
        </div>

        {subcategories.length > 0 && (
          <nav aria-label={t('category.subcategories')} className="flex flex-wrap gap-2">
            {!parentCategory && (
              <Link
                to={`/category/${category.slug}`}
                aria-current="page"
                className="rounded-full bg-maltablue px-3 py-1.5 text-sm font-medium text-white"
              >
                {t('category.all', { name: categoryName(category.slug, category.name) })} <span className="ml-1 opacity-80">{category.listing_count}</span>
              </Link>
            )}
            {subcategories.map((subcategory) => {
              const isSelected = subcategory.slug === slug;
              return (
                <Link
                  key={subcategory.id}
                  to={`/category/${subcategory.slug}`}
                  aria-current={isSelected ? 'page' : undefined}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium ${
                    isSelected ? 'bg-suqteal text-white' : 'bg-white text-gray-700 hover:bg-emerald-50'
                  }`}
                >
                  {categoryName(subcategory.slug, subcategory.name)} <span className="ml-1 opacity-70">{subcategory.listing_count}</span>
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      <section aria-label={t('category.filter_listings')} className="rounded-xl border border-gray-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="min-price" className="mb-1 block text-xs font-medium uppercase text-gray-500">{t('category.min_price')}</label>
            <input
              id="min-price"
              type="number"
              min="0"
              className="input"
              value={filters.minPrice}
              onChange={(event) => updateFilter('minPrice', event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="max-price" className="mb-1 block text-xs font-medium uppercase text-gray-500">{t('category.max_price')}</label>
            <input
              id="max-price"
              type="number"
              min="0"
              className="input"
              value={filters.maxPrice}
              onChange={(event) => updateFilter('maxPrice', event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="location-filter" className="mb-1 block text-xs font-medium uppercase text-gray-500">{t('category.location')}</label>
            <input
              id="location-filter"
              type="text"
              className="input"
              value={filters.location}
              onChange={(event) => updateFilter('location', event.target.value)}
              placeholder={t('category.location_placeholder')}
            />
          </div>
          <div>
            <label htmlFor="listing-sort" className="mb-1 block text-xs font-medium uppercase text-gray-500">{t('category.sort')}</label>
            <select id="listing-sort" className="input" value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="newest">{t('category.sort_newest')}</option>
              <option value="price_asc">{t('category.sort_price_asc')}</option>
              <option value="price_desc">{t('category.sort_price_desc')}</option>
            </select>
          </div>
        </div>
      </section>

      <section aria-live="polite" className="space-y-4">
        <p className="text-sm text-gray-600">
          {t(pagination.total === 1 ? 'category.total_one' : 'category.total', { count: pagination.total })}
        </p>
        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((item) => (
              <div key={item} className="card animate-pulse">
                <div className="h-48 bg-gray-200" />
                <div className="p-4">
                  <div className="mb-2 h-4 w-3/4 rounded bg-gray-200" />
                  <div className="h-4 w-1/2 rounded bg-gray-200" />
                </div>
              </div>
            ))}
          </div>
        ) : listings.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-lg text-gray-500">{t('category.empty')}</p>
            <p className="text-sm text-gray-400">{t('category.empty_hint')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {listings.map((listing) => (
              <ListingCard key={listing.id} listing={listing} />
            ))}
          </div>
        )}
      </section>

      {pagination.pages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button
            disabled={pagination.page === 1}
            onClick={() => setPagination((current) => ({ ...current, page: current.page - 1 }))}
            className="rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50 disabled:pointer-events-none disabled:opacity-50"
          >
            {t('common.previous')}
          </button>
          <span className="px-4 py-2 text-sm text-gray-600">
            {t('common.page', { page: pagination.page, pages: pagination.pages })}
          </span>
          <button
            disabled={pagination.page === pagination.pages}
            onClick={() => setPagination((current) => ({ ...current, page: current.page + 1 }))}
            className="rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50 disabled:pointer-events-none disabled:opacity-50"
          >
            {t('common.next')}
          </button>
        </div>
      )}
    </div>
  );
};

export default CategoryListings;
