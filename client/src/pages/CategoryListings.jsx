import { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../services/api';
import ListingCard from '../components/ListingCard';
import JobFeedSection from '../components/JobFeedSection';
import { ListingGridSkeleton } from '../components/LoadingSkeletons';
import { ErrorState } from '../components/AsyncState';
import { ChevronLeft, Plus } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { Helmet } from 'react-helmet-async';

const CategoryListings = () => {
  const { t, categoryName, categoryDescription } = useLanguage();
  const { slug } = useParams();
  const [categoryInfo, setCategoryInfo] = useState(null);
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryVersion, setRetryVersion] = useState(0);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 1 });
  const [filters, setFilters] = useState({ minPrice: '', maxPrice: '', location: '' });
  const [sort, setSort] = useState('newest');

  useEffect(() => {
    api.getCached(`/categories/${slug}`)
      .then((response) => setCategoryInfo(response.data))
      .catch(() => setCategoryInfo(null));
  }, [slug]);

  useEffect(() => {
    setLoading(true);
    setLoadError(false);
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
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, [slug, filters.minPrice, filters.maxPrice, filters.location, pagination.page, sort, retryVersion]);

  const category = categoryInfo?.category;
  const parentCategory = categoryInfo?.parentCategory;
  const subcategories = categoryInfo?.subcategories || [];

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPagination((current) => ({ ...current, page: 1 }));
  };

  const categoryLabel = category ? categoryName(category.slug, category.name) : 'Local listings';
  const pageTitle = category ? `${categoryLabel} in Malta | SUQ Malta` : 'Browse Local Listings in Malta | SUQ Malta';
  const pageDescription = category
    ? `Browse ${categoryLabel.toLowerCase()} for sale and discover local listings across Malta and Gozo on SUQ.`
    : 'Browse local marketplace listings across Malta and Gozo on SUQ.';
  const canonicalUrl = `https://suq-demo.onrender.com/category/${slug}`;

  return (
    <>
      <Helmet>
        <title>{pageTitle}</title>
        <meta name="description" content={pageDescription} />
        <meta name="robots" content={filters.minPrice || filters.maxPrice || filters.location || pagination.page > 1 || sort !== 'newest' ? 'noindex,follow' : 'index,follow'} />
        <link rel="canonical" href={canonicalUrl} />
        <meta property="og:type" content="website" />
        <meta property="og:locale" content="en_MT" />
        <meta property="og:title" content={pageTitle} />
        <meta property="og:description" content={pageDescription} />
        <meta property="og:url" content={canonicalUrl} />
      </Helmet>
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

      {(slug === 'jobs' || (parentCategory?.slug === 'jobs')) && <JobFeedSection categorySlug={slug} />}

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
          <ListingGridSkeleton count={6} columns="sm:grid-cols-2 lg:grid-cols-3" />
        ) : loadError ? (
          <ErrorState title="Listings unavailable" description="Please try again. Your filters have been kept." onRetry={() => setRetryVersion((value) => value + 1)} />
        ) : listings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-suqteal"><Plus size={26} /></div>
            <p className="mt-4 text-lg font-semibold text-gray-900">{t('category.empty')}</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-gray-500">{t('category.empty_hint')}</p>
            <Link to="/create-listing" className="mt-5 inline-flex items-center gap-2 rounded-lg bg-suqteal px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800">
              <Plus size={17} /> {t('category.be_first')}
            </Link>
            {subcategories.some((item) => Number(item.listing_count) > 0) && (
              <div className="mx-auto mt-8 max-w-2xl">
                <p className="mb-3 text-sm font-semibold text-gray-700">{t('category.try_popular')}</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {subcategories.filter((item) => Number(item.listing_count) > 0)
                    .sort((a, b) => Number(b.listing_count) - Number(a.listing_count)).slice(0, 4)
                    .map((item) => (
                      <Link key={item.id} to={`/category/${item.slug}`} className="rounded-full border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-medium text-suqteal hover:border-suqteal hover:bg-emerald-50">
                        {categoryName(item.slug, item.name)} · {item.listing_count}
                      </Link>
                    ))}
                </div>
              </div>
            )}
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
    </>
  );
};

export default CategoryListings;
