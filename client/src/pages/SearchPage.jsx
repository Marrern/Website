import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../services/api';
import ListingCard from '../components/ListingCard';
import { ListingGridSkeleton } from '../components/LoadingSkeletons';
import LocationAutocomplete from '../components/LocationAutocomplete';
import { ArrowLeft, ChevronDown, ChevronUp, Filter, MapPin, Search, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { toast } from 'react-hot-toast';
import { Helmet } from 'react-helmet-async';

const PAGE_LIMIT = 20;
const DISTANCE_OPTIONS = [5, 10, 25, 50, 100];

const readFilters = (params) => ({
  location: params.get('location') || '',
  latitude: params.get('latitude') || '',
  longitude: params.get('longitude') || '',
  island: params.get('island') || '',
  radius: params.get('radius') || '',
  category: params.get('category') || '',
  subcategory: params.get('subcategory') || '',
  sort: params.get('sort') || 'newest',
  minPrice: params.get('minPrice') || '',
  maxPrice: params.get('maxPrice') || '',
});

const createSearchParams = (query, filters) => {
  const params = new URLSearchParams();
  const trimmedQuery = query.trim();
  const trimmedLocation = filters.location.trim();
  if (trimmedQuery) params.set('q', trimmedQuery);
  if (trimmedLocation) params.set('location', trimmedLocation);
  if (filters.island) params.set('island', filters.island);
  if (filters.category) params.set('category', filters.category);
  if (filters.subcategory) params.set('subcategory', filters.subcategory);
  if (filters.sort && filters.sort !== 'newest') params.set('sort', filters.sort);
  if (filters.minPrice !== '') params.set('minPrice', filters.minPrice);
  if (filters.maxPrice !== '') params.set('maxPrice', filters.maxPrice);
  if (filters.latitude !== '' && filters.longitude !== '') {
    params.set('latitude', filters.latitude);
    params.set('longitude', filters.longitude);
  }
  if (filters.radius) params.set('radius', filters.radius);
  return params;
};

const SearchPage = () => {
  const { t, categoryName } = useLanguage();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [filters, setFilters] = useState(() => readFilters(searchParams));
  const [categories, setCategories] = useState([]);
  const [categoriesError, setCategoriesError] = useState(false);
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadErrorCode, setLoadErrorCode] = useState('');
  const [priceRangeError, setPriceRangeError] = useState(false);
  const [savedSearchName, setSavedSearchName] = useState('');
  const [savingSearch, setSavingSearch] = useState(false);
  const [pagination, setPagination] = useState({ total: 0, pages: 1 });
  const searchKey = searchParams.toString();
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const appliedFilters = readFilters(searchParams);
  const appliedCategory = categories.find((category) => category.id === appliedFilters.category);
  const appliedSubcategory = appliedCategory?.subcategories?.find((subcategory) => subcategory.id === appliedFilters.subcategory);
  const hasLocation = Boolean(filters.location.trim());
  const activeFilterCount = [
    filters.location.trim(), filters.island, filters.radius, filters.category,
    filters.subcategory, filters.sort !== 'newest' ? filters.sort : '',
    filters.minPrice, filters.maxPrice,
  ].filter(Boolean).length;
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const subcategories = categories.find((category) => category.id === filters.category)?.subcategories || [];

  useEffect(() => {
    api.getCached('/categories')
      .then((response) => setCategories(response.data.categories || []))
      .catch((error) => {
        console.error('Failed to load search categories', error);
        setCategoriesError(true);
      });
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(searchKey);
    setQuery(params.get('q') || '');
    setFilters(readFilters(params));
    setLoading(true);
    setLoadError(false);
    setLoadErrorCode('');

    api.get('/listings', {
      params: {
        search: params.get('q') || undefined,
        category: params.get('subcategory') || params.get('category') || undefined,
        sort: params.get('sort') || undefined,
        minPrice: params.get('minPrice') || undefined,
        maxPrice: params.get('maxPrice') || undefined,
        page,
        limit: PAGE_LIMIT,
        location: params.get('location') || undefined,
        island: params.get('island') || undefined,
        latitude: params.get('latitude') || undefined,
        longitude: params.get('longitude') || undefined,
        radius: params.get('radius') || undefined,
      },
    })
      .then((response) => {
        if (!active) return;
        setListings(response.data.listings || []);
        setPagination({
          total: response.data.pagination.total,
          pages: response.data.pagination.pages,
        });
      })
      .catch((error) => {
        if (!active) return;
        console.error('Failed to load search results', error);
        setListings([]);
        setPagination({ total: 0, pages: 1 });
        setLoadErrorCode(error.response?.data?.code || '');
        setLoadError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [searchKey, page]);

  const applyFilters = (event) => {
    event.preventDefault();
    if (filters.radius && !hasLocation) return;
    if (filters.minPrice && filters.maxPrice && Number(filters.minPrice) > Number(filters.maxPrice)) {
      setPriceRangeError(true);
      return;
    }
    setPriceRangeError(false);
    setSearchParams(createSearchParams(query, filters));
  };

  const saveSearch = async () => {
    const name = savedSearchName.trim();
    if (name.length < 2 || name.length > 60) {
      toast.error(t('savedSearch.invalid_name'));
      return;
    }

    setSavingSearch(true);
    try {
      await api.post('/users/saved-searches', {
        name,
        filters: Object.fromEntries(createSearchParams(query, filters).entries()),
      });
      setSavedSearchName('');
      toast.success(t('savedSearch.saved'));
    } catch (error) {
      toast.error(error.response?.data?.message || t('savedSearch.save_failed'));
    } finally {
      setSavingSearch(false);
    }
  };

  const clearFilters = () => {
    setFilters({
      location: '',
      latitude: '',
      longitude: '',
      island: '',
      radius: '',
      category: '',
      subcategory: '',
      sort: 'newest',
      minPrice: '',
      maxPrice: '',
    });
    setPriceRangeError(false);
    setSearchParams(createSearchParams(query, {
      location: '',
      latitude: '',
      longitude: '',
      island: '',
      radius: '',
      category: '',
      subcategory: '',
      sort: 'newest',
      minPrice: '',
      maxPrice: '',
    }));
  };

  const changePage = (nextPage) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('page', String(nextPage));
    setSearchParams(nextParams);
  };

  const removeAppliedFilter = (key) => {
    const nextParams = new URLSearchParams(searchParams);
    if (key === 'location') {
      ['location', 'latitude', 'longitude', 'radius'].forEach((param) => nextParams.delete(param));
    } else if (key === 'category') {
      nextParams.delete('category');
      nextParams.delete('subcategory');
    } else {
      nextParams.delete(key);
    }
    nextParams.delete('page');
    setSearchParams(nextParams);
    setFilters(readFilters(nextParams));
  };

  const appliedFilterChips = [];
  if (appliedFilters.location) appliedFilterChips.push({ key: 'location', label: appliedFilters.location });
  if (appliedFilters.radius) appliedFilterChips.push({ key: 'radius', label: t('search.within_km', { count: appliedFilters.radius }) });
  if (appliedFilters.island) appliedFilterChips.push({
    key: 'island',
    label: appliedFilters.island === 'gozo' ? t('search.gozo') : t('search.malta_island'),
  });
  if (appliedFilters.category && appliedCategory) appliedFilterChips.push({
    key: 'category',
    label: categoryName(appliedCategory.slug, appliedCategory.name),
  });
  if (appliedFilters.subcategory && appliedSubcategory) appliedFilterChips.push({
    key: 'subcategory',
    label: categoryName(appliedSubcategory.slug, appliedSubcategory.name),
  });
  if (appliedFilters.sort && appliedFilters.sort !== 'newest') {
    const sortLabels = {
      popular: t('search.sort_popular'),
      price_asc: t('search.sort_price_asc'),
      price_desc: t('search.sort_price_desc'),
    };
    appliedFilterChips.push({ key: 'sort', label: sortLabels[appliedFilters.sort] || appliedFilters.sort });
  }
  if (appliedFilters.minPrice) appliedFilterChips.push({ key: 'minPrice', label: t('search.from_price', { price: appliedFilters.minPrice }) });
  if (appliedFilters.maxPrice) appliedFilterChips.push({ key: 'maxPrice', label: t('search.to_price', { price: appliedFilters.maxPrice }) });

  return (
    <>
      <Helmet>
        <title>Search Listings in Malta | SUQ Malta</title>
        <meta name="description" content="Search local listings across Malta and Gozo on SUQ." />
        <meta name="robots" content="noindex,follow" />
      </Helmet>
      <div className="space-y-6">
      <div className="mb-4 flex items-center gap-2">
        <button onClick={() => window.history.back()} className="flex items-center gap-1 text-sm text-maltablue hover:underline">
          <ArrowLeft size={16} /> {t('form.back')}
        </button>
        <h1 className="text-2xl font-bold text-gray-900">
          {query ? t('search.results_for', { query }) : t('search.results_title')}
        </h1>
      </div>

      <form onSubmit={applyFilters} className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input
              type="text"
              aria-label={t('search.placeholder')}
              className="input pl-11"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('search.placeholder')}
            />
          </div>
          <button type="submit" aria-label={t('nav.search')} className="btn-primary px-6">
            <Search size={20} />
          </button>
        </div>

        <div className="flex justify-start">
          <button
            type="button"
            onClick={() => setAdvancedOpen((open) => !open)}
            aria-expanded={advancedOpen}
            aria-controls="search-advanced-filters"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:border-emerald-200 hover:bg-emerald-50 hover:text-maltablue focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:ring-offset-2"
          >
            <Filter size={17} aria-hidden="true" />
            <span>{advancedOpen ? t('search.hide_advanced_filters') : t('search.advanced_filters')}</span>
            {activeFilterCount > 0 && (
              <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
                {activeFilterCount}
              </span>
            )}
            {advancedOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
          </button>
        </div>

        {advancedOpen && (
          <div id="search-advanced-filters" className="space-y-4 border-t border-gray-100 pt-4">
        {categoriesError && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{t('search.categories_error')}</p>
        )}

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="search-location" className="mb-1 flex items-center gap-1.5 text-sm font-medium text-gray-700">
              <MapPin size={15} aria-hidden="true" /> {t('search.location')}
            </label>
            <LocationAutocomplete
              id="search-location"
              value={filters.location}
              placeholder={t('search.location_placeholder')}
              onChange={(location) => setFilters((previous) => ({
                ...previous,
                location,
                latitude: '',
                longitude: '',
              }))}
              onSelect={({ latitude, longitude }) => setFilters((previous) => ({
                ...previous,
                latitude: latitude ?? '',
                longitude: longitude ?? '',
              }))}
            />
            <p id="search-location-help" className="mt-1 text-xs text-gray-500">{t('search.location_help')}</p>
          </div>

          <div>
            <label htmlFor="search-island" className="mb-1 block text-sm font-medium text-gray-700">{t('search.island')}</label>
            <select
              id="search-island"
              className="input"
              value={filters.island}
              onChange={(event) => setFilters((previous) => ({ ...previous, island: event.target.value }))}
            >
              <option value="">{t('search.any_island')}</option>
              <option value="malta">{t('search.malta_island')}</option>
              <option value="gozo">{t('search.gozo')}</option>
            </select>
          </div>

          <div>
            <label htmlFor="search-radius" className="mb-1 block text-sm font-medium text-gray-700">{t('search.distance')}</label>
            <select
              id="search-radius"
              className="input"
              value={filters.radius}
              aria-describedby={!hasLocation && filters.radius ? 'search-radius-help' : undefined}
              onChange={(event) => setFilters((previous) => ({ ...previous, radius: event.target.value }))}
            >
              <option value="">{t('search.any_distance')}</option>
              {DISTANCE_OPTIONS.map((distance) => (
                <option key={distance} value={distance}>{t('search.within_km', { count: distance })}</option>
              ))}
            </select>
            {!hasLocation && filters.radius && (
              <p id="search-radius-help" role="status" className="mt-1 text-xs text-amber-700">
                {t('search.distance_requires_location')}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="search-category" className="mb-1 block text-sm font-medium text-gray-700">{t('search.category')}</label>
            <select
              id="search-category"
              className="input"
              value={filters.category}
              onChange={(event) => setFilters((previous) => ({
                ...previous,
                category: event.target.value,
                subcategory: '',
              }))}
            >
              <option value="">{t('search.any_category')}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.icon} {categoryName(category.slug, category.name)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="search-subcategory" className="mb-1 block text-sm font-medium text-gray-700">{t('search.subcategory')}</label>
            <select
              id="search-subcategory"
              className="input"
              value={filters.subcategory}
              disabled={!filters.category || subcategories.length === 0}
              onChange={(event) => setFilters((previous) => ({ ...previous, subcategory: event.target.value }))}
            >
              <option value="">{t('search.any_subcategory')}</option>
              {subcategories.map((subcategory) => (
                <option key={subcategory.id} value={subcategory.id}>
                  {categoryName(subcategory.slug, subcategory.name)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="search-sort" className="mb-1 block text-sm font-medium text-gray-700">{t('search.sort')}</label>
            <select
              id="search-sort"
              className="input"
              value={filters.sort}
              onChange={(event) => setFilters((previous) => ({ ...previous, sort: event.target.value }))}
            >
              <option value="newest">{t('search.sort_newest')}</option>
              <option value="popular">{t('search.sort_popular')}</option>
              <option value="price_asc">{t('search.sort_price_asc')}</option>
              <option value="price_desc">{t('search.sort_price_desc')}</option>
            </select>
          </div>

          <div>
            <label htmlFor="search-min-price" className="mb-1 block text-sm font-medium text-gray-700">{t('search.minimum_price')}</label>
            <input
              id="search-min-price"
              type="number"
              min="0"
              step="0.01"
              className="input"
              value={filters.minPrice}
              onChange={(event) => {
                setFilters((previous) => ({ ...previous, minPrice: event.target.value }));
                setPriceRangeError(false);
              }}
            />
          </div>

          <div>
            <label htmlFor="search-max-price" className="mb-1 block text-sm font-medium text-gray-700">{t('search.maximum_price')}</label>
            <input
              id="search-max-price"
              type="number"
              min="0"
              step="0.01"
              className="input"
              value={filters.maxPrice}
              onChange={(event) => {
                setFilters((previous) => ({ ...previous, maxPrice: event.target.value }));
                setPriceRangeError(false);
              }}
            />
          </div>
        </div>

        {priceRangeError && (
          <p role="alert" className="text-sm text-red-700">{t('search.invalid_price_range')}</p>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-gray-100 pt-4">
          <button type="button" onClick={clearFilters} className="btn-secondary px-4 py-2">
            {t('search.clear_filters')}
          </button>
          <button type="submit" className="btn-primary inline-flex items-center gap-2 px-4 py-2">
            <Filter size={16} aria-hidden="true" /> {t('search.apply_filters')}
          </button>
        </div>
        {user && (
          <div className="flex flex-col gap-2 border-t border-gray-100 pt-4 sm:flex-row">
            <label htmlFor="saved-search-name" className="sr-only">{t('savedSearch.name')}</label>
            <input
              id="saved-search-name"
              type="text"
              maxLength={60}
              className="input min-w-0 flex-1"
              value={savedSearchName}
              onChange={(event) => setSavedSearchName(event.target.value)}
              placeholder={t('savedSearch.name_placeholder')}
            />
            <button type="button" onClick={saveSearch} disabled={savingSearch} className="btn-secondary px-4 py-2">
              {savingSearch ? t('savedSearch.saving') : t('savedSearch.save')}
            </button>
          </div>
        )}
          </div>
        )}
      </form>

      {appliedFilterChips.length > 0 && (
        <section aria-label={t('search.active_filters')} className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {appliedFilterChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => removeAppliedFilter(chip.key)}
                aria-label={t('search.remove_filter', { filter: chip.label })}
                className="inline-flex min-h-9 items-center gap-2 rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-900 transition hover:border-emerald-300 hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:ring-offset-2"
              >
                <span>{chip.label}</span>
                <X size={14} aria-hidden="true" />
              </button>
            ))}
            <button
              type="button"
              onClick={clearFilters}
              className="min-h-9 rounded-full px-3 py-1.5 text-sm font-semibold text-maltablue underline-offset-2 hover:underline focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:ring-offset-2"
            >
              {t('search.clear_filters')}
            </button>
          </div>
        </section>
      )}

      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-600">
          {t(pagination.total === 1 ? 'search.result_found' : 'search.results_found', { count: pagination.total })}
        </p>
      </div>

      {loading ? (
        <ListingGridSkeleton count={6} columns="sm:grid-cols-2 lg:grid-cols-3" />
      ) : loadError ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          {loadErrorCode === 'DISTANCE_LOCALITY_NOT_RECOGNIZED'
            ? t('search.distance_locality_unrecognized')
            : loadErrorCode === 'INVALID_PRICE_RANGE'
              ? t('search.invalid_price_range')
              : t('search.load_error')}
        </div>
      ) : listings.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-lg text-gray-500">{t('search.no_results')}</p>
          <p className="text-sm text-gray-400">{t('search.adjust')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {listings.map((listing) => (
            <ListingCard key={listing.id} listing={listing} />
          ))}
        </div>
      )}

      {pagination.pages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button
            disabled={page === 1}
            onClick={() => changePage(page - 1)}
            className="rounded-lg border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50 disabled:pointer-events-none disabled:opacity-50"
          >
            {t('common.previous')}
          </button>
          <span className="px-4 py-2 text-sm text-gray-600">
            {t('common.page', { page, pages: pagination.pages })}
          </span>
          <button
            disabled={page === pagination.pages}
            onClick={() => changePage(page + 1)}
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

export default SearchPage;
