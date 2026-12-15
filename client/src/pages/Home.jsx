import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';
import ListingCard from '../components/ListingCard';
import CategoryCard from '../components/CategoryCard';
import { ArrowRight, MapPin, TrendingUp } from 'lucide-react';

const CATEGORIES = [
  { name: 'Property', slug: 'property', icon: '🏠', image: '/images/listings/property.jpg' },
  { name: 'Cars & Vehicles', slug: 'cars-vehicles', icon: '🚗', image: '/images/listings/cars/toyota-yaris.jpg' },
  { name: 'Electronics', slug: 'electronics', icon: '📱', image: '/images/listings/electronics.jpg' },
  { name: 'Home & Garden', slug: 'home-garden', icon: '🪑', image: '/images/listings/home-garden.jpg' },
  { name: 'Fashion', slug: 'fashion', icon: '👕', image: '/images/listings/fashion.jpg' },
  { name: 'Jobs', slug: 'jobs', icon: '💼', image: '/images/listings/jobs.jpg' },
  { name: 'Services', slug: 'services', icon: '🔧', image: '/images/listings/services.jpg' },
  { name: 'Hobbies & Sports', slug: 'hobbies-sports', icon: '⚽', image: '/images/listings/hobbies.jpg' },
];

const Home = () => {
  const { user } = useAuth();
  const { t, categoryName } = useLanguage();
  const [listings, setListings] = useState([]);
  const [popularListings, setPopularListings] = useState([]);
  const [categoryCounts, setCategoryCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [popularLoading, setPopularLoading] = useState(true);
  const [popularLoadError, setPopularLoadError] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    api.get('/categories')
      .then((res) => {
        setCategoryCounts(Object.fromEntries(
          (res.data.categories || []).map((category) => [category.slug, category.listing_count])
        ));
      })
      .catch((error) => console.error('Failed to load category counts', error));
  }, []);

  useEffect(() => {
    api.get('/listings/recent?limit=8')
      .then((res) => setListings(res.data.listings || []))
      .catch((error) => {
        console.error('Failed to load recent listings', error);
        setLoadError(true);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    api.get('/listings', { params: { sort: 'popular', limit: 4 } })
      .then((res) => setPopularListings(res.data.listings || []))
      .catch((error) => {
        console.error('Failed to load popular listings', error);
        setPopularLoadError(true);
      })
      .finally(() => setPopularLoading(false));
  }, []);

  const propertyCount = categoryCounts.property || 0;

  return (
    <div className="space-y-12 pb-8">
      <section className="grid overflow-hidden rounded-3xl bg-gradient-to-br from-[#eef5f1] via-[#fbfaf6] to-[#f8f0db] lg:min-h-[420px] lg:grid-cols-[1.05fr_.95fr]">
        <div className="flex flex-col justify-center px-6 py-10 sm:px-10 lg:px-14 lg:py-14">
          <p className="mb-5 inline-flex w-fit items-center gap-2 rounded-full bg-white/80 px-3 py-1.5 text-sm font-semibold uppercase tracking-[0.1em] text-maltablue shadow-sm">
            <MapPin size={16} className="text-suqgold" aria-hidden="true" />
            {t('home.eyebrow')}
          </p>
          <h1 className="max-w-xl text-4xl font-semibold leading-[1.08] text-suqteal sm:text-5xl lg:text-[3.5rem]">
            {t('home.title_first')}
            <br />
            {t('home.title_second')}
          </h1>
          <p className="mt-5 max-w-lg text-base leading-7 text-gray-600 sm:text-lg">
            {t('home.description')}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-2.5">
            <span className="mr-1 text-sm font-semibold text-[#526578]">{t('home.good_start')}</span>
            {[
              ['property', 'Property'],
              ['cars-vehicles', 'Cars & Vehicles'],
              ['home-garden', 'Home & Garden'],
            ].map(([slug, fallback]) => (
              <Link
                key={slug}
                to={`/category/${slug}`}
                className="rounded-full border border-white/90 bg-white/85 px-3.5 py-2 text-sm font-semibold text-suqteal shadow-sm transition-colors hover:border-suqteal hover:bg-suqteal hover:text-white"
              >
                {categoryName(slug, fallback)}
              </Link>
            ))}
          </div>
        </div>

        <Link
          to="/category/property"
          className="group relative mx-4 mb-4 min-h-[260px] overflow-hidden rounded-2xl sm:mx-6 lg:mx-0 lg:mb-0 lg:min-h-0 lg:rounded-none"
          aria-label={t('home.browse_property', {
            count: propertyCount ? t('home.available_count', { count: propertyCount }) : '',
          })}
        >
          <span className="absolute left-5 top-5 z-10 rounded-full bg-suqgold px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-suqteal shadow">
            {t('home.island_pick')}
          </span>
          <img
            src="/images/listings/property.jpg"
            alt={t('home.image_alt')}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
          <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4 text-white sm:bottom-7 sm:left-7 sm:right-7">
            <div>
              <p className="text-sm font-medium text-white/80">{t('home.property_teaser')}</p>
              <p className="mt-1 text-xl font-semibold">{t('home.property_in_malta')}</p>
            </div>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-gray-900 transition-transform group-hover:translate-x-1" aria-hidden="true">
              <ArrowRight size={20} />
            </span>
          </div>
        </Link>
      </section>

      <section aria-labelledby="popular-heading" className="rounded-3xl border border-emerald-100 bg-[#f3f8f5] p-5 sm:p-7">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <p className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-maltablue">
              <TrendingUp size={16} className="text-suqgold" aria-hidden="true" />
              {t('home.popular_subtitle')}
            </p>
            <h2 id="popular-heading" className="text-2xl font-semibold text-suqteal">
              {t('home.popular_title')}
            </h2>
          </div>
          <Link to="/search" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-maltablue hover:underline">
            {t('home.see_all')} <ArrowRight size={16} />
          </Link>
        </div>
        {popularLoading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div key={item} className="card animate-pulse">
                <div className="h-48 bg-[#dceae3]" />
                <div className="p-4">
                  <div className="mb-2 h-4 w-3/4 rounded bg-[#dceae3]" />
                  <div className="h-4 w-1/2 rounded bg-[#dceae3]" />
                </div>
              </div>
            ))}
          </div>
        ) : popularLoadError ? (
          <p className="rounded-xl border border-[#d8e6ef] bg-white p-6 text-sm text-gray-600">
            {t('home.popular_load_error')}
          </p>
        ) : popularListings.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {popularListings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
          </div>
        ) : (
          <p className="rounded-xl border border-[#d8e6ef] bg-white p-6 text-sm text-gray-600">
            {t('home.popular_empty')}
          </p>
        )}
      </section>

      <section aria-labelledby="categories-heading">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <p className="mb-1 text-sm font-medium text-gray-500">{t('home.categories_subtitle')}</p>
            <h2 id="categories-heading" className="text-2xl font-semibold tracking-tight text-gray-900">{t('home.categories_title')}</h2>
          </div>
          <Link to="/search" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-maltablue hover:underline">
            {t('home.all_listings')} <ArrowRight size={16} />
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CATEGORIES.map((category) => (
            <CategoryCard
              key={category.slug}
              category={{ ...category, name: categoryName(category.slug, category.name) }}
              count={categoryCounts[category.slug] || 0}
              image={category.image}
            />
          ))}
        </div>
      </section>

      <section aria-labelledby="recent-heading">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <p className="mb-1 text-sm font-medium text-gray-500">{t('home.recent_subtitle')}</p>
            <h2 id="recent-heading" className="text-2xl font-semibold tracking-tight text-gray-900">{t('home.recent_title')}</h2>
          </div>
          <Link to="/search" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-maltablue hover:underline">
            {t('home.see_all')} <ArrowRight size={16} />
          </Link>
        </div>
        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div key={item} className="card animate-pulse">
                <div className="h-48 bg-gray-200" />
                <div className="p-4">
                  <div className="mb-2 h-4 w-3/4 rounded bg-gray-200" />
                  <div className="h-4 w-1/2 rounded bg-gray-200" />
                </div>
              </div>
            ))}
          </div>
        ) : loadError ? (
          <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-600">
            {t('home.load_error')}
          </p>
        ) : listings.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {listings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
          </div>
        ) : (
          <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-600">
            {t('home.empty')}
          </p>
        )}
      </section>

      {!user && (
        <section className="flex flex-col gap-5 rounded-2xl border border-gray-200 bg-white px-6 py-7 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div>
            <h2 className="text-xl font-semibold text-gray-900">{t('home.sell_title')}</h2>
            <p className="mt-1 text-sm text-gray-600">{t('home.sell_description')}</p>
          </div>
          <Link to="/create-listing" className="btn-primary inline-flex items-center gap-2 self-start sm:self-auto">
            {t('nav.post_ad')} <ArrowRight size={18} />
          </Link>
        </section>
      )}
    </div>
  );
};

export default Home;
