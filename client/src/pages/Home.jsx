import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Helmet } from 'react-helmet-async';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';
import ListingCard from '../components/ListingCard';
import CategoryCard from '../components/CategoryCard';
import { ListingGridSkeleton } from '../components/LoadingSkeletons';
import { EmptyState, ErrorState } from '../components/AsyncState';
import { ArrowRight, Search, ShieldCheck, MessageCircle, Users, Sparkles, Eye, MapPin, LocateFixed } from 'lucide-react';

const RECENTLY_VIEWED_KEY = 'suq_recently_viewed';

const CATEGORIES = [
  { name: 'Property', slug: 'property', icon: '🏠', image: 'https://images.pexels.com/photos/34365486/pexels-photo-34365486/free-photo-of-modern-residential-apartments-in-urban-setting.jpeg?auto=compress&cs=tinysrgb&w=320&h=320&fit=crop' },
  { name: 'Cars & Vehicles', slug: 'cars-vehicles', icon: '🚗', image: 'https://images.pexels.com/photos/27138926/pexels-photo-27138926/free-photo-of-a-silver-ford-focus-parked-on-the-side-of-a-street.jpeg?auto=compress&cs=tinysrgb&w=320&h=320&fit=crop' },
  { name: 'Electronics', slug: 'electronics', icon: '📱', image: '/images/listings/electronics.jpg' },
  { name: 'Home & Garden', slug: 'home-garden', icon: '🪑', image: 'https://images.pexels.com/photos/8919730/pexels-photo-8919730.jpeg?auto=compress&cs=tinysrgb&w=320&h=320&fit=crop' },
  { name: 'Fashion', slug: 'fashion', icon: '👕', image: '/images/listings/fashion.jpg' },
  { name: 'Jobs', slug: 'jobs', icon: '💼', image: '/images/listings/jobs.jpg' },
  { name: 'Services', slug: 'services', icon: '🔧', image: '/images/listings/services.jpg' },
  { name: 'Pets & Accessories', slug: 'pets-accessories', icon: '🐾', image: 'https://images.pexels.com/photos/16395147/pexels-photo-16395147.jpeg?auto=compress&cs=tinysrgb&w=320&h=320&fit=crop' },
  { name: 'Hobbies & Sports', slug: 'hobbies-sports', icon: '⚽', image: '/images/listings/hobbies.jpg' },
  { name: 'Baby & Kids', slug: 'baby-kids', icon: '🧸', image: 'https://images.pexels.com/photos/3662667/pexels-photo-3662667.jpeg?auto=compress&cs=tinysrgb&w=320&h=320&fit=crop' },
];

const uniqueListings = (items) => {
  const seen = new Set();
  return (items || []).filter((item) => {
    if (!item?.id || item.status !== 'active' || seen.has(String(item.id))) return false;
    seen.add(String(item.id));
    return true;
  });
};

const ListingRail = ({ id, title, subtitle, icon: Icon, listings, loading, emptyText, to = '/search', t, action, notice, error = false }) => (
  <section aria-labelledby={id} className="min-w-0">
    <div className="mb-4 flex items-end justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        {Icon && <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#eef7f1] text-[#177766]"><Icon size={20} strokeWidth={2.1} /></span>}
        <div className="min-w-0">
          <h2 id={id} className="text-xl font-semibold tracking-tight text-gray-900 sm:text-2xl">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-gray-500">{subtitle}</p>}
        </div>
      </div>
      <Link to={to} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-semibold text-suqteal hover:underline">{t('home.see_more')} <ArrowRight size={16} /></Link>
    </div>
    {action && <div className="mb-3 flex flex-wrap items-center gap-2"><button type="button" onClick={action.onClick} disabled={action.disabled} className="inline-flex items-center gap-2 rounded-full border border-[#d7e8df] bg-white px-3 py-2 text-sm font-semibold text-suqteal shadow-sm transition hover:bg-[#f3faf6] disabled:cursor-wait disabled:opacity-60"><LocateFixed size={16} />{action.label}</button>{notice && <span role="status" className="text-xs text-amber-700">{notice}</span>}</div>}
    {loading ? (
      <div className="flex gap-3 overflow-hidden pb-2">
        {[0, 1, 2].map((item) => <div key={item} className="h-[330px] w-[245px] shrink-0 animate-pulse rounded-2xl bg-gray-100" />)}
      </div>
    ) : error ? (<ErrorState title="Could not load this section" description="Please try again in a moment." onRetry={() => window.location.reload()} />) : listings.length ? (
      <div className="-mx-1 flex items-stretch snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-3 [scrollbar-width:thin]">
        {listings.map((listing) => <div key={listing.id} className="h-full w-[245px] shrink-0 snap-start sm:w-[260px]"><ListingCard listing={listing} /></div>)}
      </div>
    ) : <p className="rounded-2xl border border-dashed border-gray-200 bg-[#fcfcfa] px-5 py-5 text-sm text-gray-500">{emptyText}</p>}
  </section>
);

const Home = () => {
  const { user, favorites, favoritesLoading } = useAuth();
  const navigate = useNavigate();
  const { t, categoryName } = useLanguage();
  const [listings, setListings] = useState([]);
  const [popularListings, setPopularListings] = useState([]);
  const [featuredListings, setFeaturedListings] = useState([]);
  const [featuredLoading, setFeaturedLoading] = useState(true);
  const [featuredLoadError, setFeaturedLoadError] = useState(false);
  const [nearbyCoordinates, setNearbyCoordinates] = useState(null);
  const [nearbyError, setNearbyError] = useState('');
  const [pickedListings, setPickedListings] = useState([]);
  const [recentlyViewed, setRecentlyViewed] = useState([]);
  const [serviceListings, setServiceListings] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [servicesLoading, setServicesLoading] = useState(true);
  const [servicesLoadError, setServicesLoadError] = useState(false);
  const [categoryCounts, setCategoryCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [popularLoading, setPopularLoading] = useState(true);
  const [popularLoadError, setPopularLoadError] = useState(false);
  const [pickedLoading, setPickedLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const viewedStorageKey = user?.id ? RECENTLY_VIEWED_KEY + ':' + user.id : RECENTLY_VIEWED_KEY + ':guest';

  // Reuse a previously granted browser permission without prompting on page load.
  // If permission is still undecided, the user can opt in with the location button.
  useEffect(() => {
    let cancelled = false;
    if (!navigator.geolocation || !navigator.permissions?.query) return undefined;
    navigator.permissions.query({ name: 'geolocation' })
      .then((permission) => {
        if (cancelled || permission.state !== 'granted') return;
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => {
            if (!cancelled) setNearbyCoordinates({ latitude: coords.latitude, longitude: coords.longitude });
          },
          () => {},
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
        );
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    api.getCached('/categories')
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
    let cancelled = false;
    const loadPopularNearby = async () => {
      setPopularLoading(true);
      setPopularLoadError(false);
      try {
        let response;
        if (nearbyCoordinates) {
          response = await api.get('/listings', { params: {
            sort: 'distance',
            limit: 8,
            latitude: nearbyCoordinates.latitude,
            longitude: nearbyCoordinates.longitude,
            radius: 5,
          } });
        } else if (user?.location) {
          try {
            response = await api.get('/listings', { params: {
              sort: 'distance',
              limit: 8,
              location: user.location,
              radius: 5,
            } });
          } catch (error) {
            if (error.response?.status !== 400) throw error;
            response = await api.get('/listings', { params: {
              sort: 'popular', limit: 8, location: user.location,
            } });
          }
          if (!(response.data.listings || []).length) {
            const localityFallback = await api.get('/listings', { params: {
              sort: 'popular', limit: 8, location: user.location,
            } });
            if ((localityFallback.data.listings || []).length) response = localityFallback;
          }
        } else {
          response = await api.get('/listings', { params: { sort: 'popular', limit: 8 } });
        }
        if (!cancelled) setPopularListings(response.data.listings || []);
      } catch (error) {
        console.error('Failed to load nearby popular listings', error);
        if (!cancelled) setPopularLoadError(true);
      } finally {
        if (!cancelled) setPopularLoading(false);
      }
    };
    loadPopularNearby();
    return () => { cancelled = true; };
  }, [user?.location, nearbyCoordinates]);

  useEffect(() => {
    let cancelled = false;
    api.get('/listings', { params: { sort: 'popular', limit: 8 } })
      .then((res) => { if (!cancelled) setFeaturedListings(res.data.listings || []); })
      .catch((error) => {
        console.error('Failed to load featured listings', error);
        if (!cancelled) setFeaturedLoadError(true);
      })
      .finally(() => { if (!cancelled) setFeaturedLoading(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadPicks = async () => {
      if (favoritesLoading) return;
      const preferredCategories = [...new Set((favorites || [])
        .map((item) => item.parent_category_slug || item.category_slug)
        .filter(Boolean))].slice(0, 3);

      if (!preferredCategories.length) {
        setPickedListings(uniqueListings(listings).slice(0, 6));
        setPickedLoading(loading);
        return;
      }

      setPickedLoading(true);
      try {
        const responses = await Promise.all(preferredCategories.map((category) =>
          api.get('/listings', { params: { category, sort: 'popular', limit: 6 } })
        ));
        if (!cancelled) {
          setPickedListings(uniqueListings(responses.flatMap((response) => response.data.listings || []))
            .filter((item) => !(favorites || []).some((favorite) => String(favorite.id) === String(item.id)))
            .slice(0, 8));
        }
      } catch (error) {
        console.error('Failed to load personalised listings', error);
        if (!cancelled) setPickedListings(uniqueListings(listings).slice(0, 6));
      } finally {
        if (!cancelled) setPickedLoading(false);
      }
    };
    loadPicks();
    return () => { cancelled = true; };
  }, [favorites, favoritesLoading, listings, loading]);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(viewedStorageKey) || '[]');
      setRecentlyViewed(uniqueListings(stored).slice(0, 8));
    } catch (error) {
      console.warn('Could not read recently viewed listings', error);
      setRecentlyViewed([]);
    }
  }, [viewedStorageKey]);

  useEffect(() => {
    api.get('/listings', { params: { category: 'services', sort: 'newest', limit: 4 } })
      .then((res) => setServiceListings(res.data.listings || []))
      .catch((error) => { console.error('Failed to load local services', error); setServicesLoadError(true); })
      .finally(() => setServicesLoading(false));
  }, []);

  const requestNearbyLocation = () => {
    setNearbyError('');
    if (!navigator.geolocation) {
      setNearbyError(t('home.location_unavailable'));
      return;
    }
    setPopularLoading(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setNearbyCoordinates({ latitude: coords.latitude, longitude: coords.longitude });
      },
      (error) => {
        setPopularLoading(false);
        setNearbyError(error.code === 1 ? t('home.location_denied') : t('home.location_unavailable'));
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  };

  // Once a listing has been opened, move it out of recommendations and into
  // Recently viewed so it is visible there rather than being hidden as a duplicate.
  const viewedIds = useMemo(() => new Set(recentlyViewed.map((item) => String(item.id))), [recentlyViewed]);
  const pickedVisible = useMemo(() => uniqueListings(pickedListings)
    .filter((item) => !viewedIds.has(String(item.id)))
    .slice(0, 6), [pickedListings, viewedIds]);
  const viewedVisible = useMemo(() => uniqueListings(recentlyViewed).slice(0, 6), [recentlyViewed]);
  const popularVisible = useMemo(() => uniqueListings(popularListings)
    .filter((item) => !pickedVisible.some((picked) => String(picked.id) === String(item.id)))
    .filter((item) => !viewedVisible.some((viewed) => String(viewed.id) === String(item.id)))
    .slice(0, 6), [popularListings, pickedVisible, viewedVisible]);

  return (
    <>
      <Helmet>
        <title>SUQ Malta | Buy, Sell &amp; Find Local Services Across Malta</title>
        <meta name="description" content="Buy and sell across Malta with SUQ. Browse property, cars, jobs, electronics, furniture and local services in towns and villages across Malta and Gozo." />
        <meta name="robots" content="index,follow,max-image-preview:large" />
        <link rel="canonical" href="https://suq-demo.onrender.com/" />
        <meta property="og:type" content="website" />
        <meta property="og:locale" content="en_MT" />
        <meta property="og:site_name" content="SUQ Malta" />
        <meta property="og:title" content="SUQ Malta | Buy, Sell &amp; Find Local Services Across Malta" />
        <meta property="og:description" content="Your local marketplace in Malta. Discover listings, jobs, property, vehicles and services." />
        <meta property="og:url" content="https://suq-demo.onrender.com/" />
        <meta name="twitter:card" content="summary_large_image" />
        <script type="application/ld+json">{JSON.stringify({
          "@context":"https://schema.org",
          "@graph":[
            {"@type":"Organization","@id":"https://suq-demo.onrender.com/#organization","name":"SUQ Malta","url":"https://suq-demo.onrender.com/","description":"A local online marketplace for buying and selling across Malta and Gozo."},
            {"@type":"WebSite","@id":"https://suq-demo.onrender.com/#website","name":"SUQ Malta","url":"https://suq-demo.onrender.com/","inLanguage":["en","mt"],"publisher":{"@id":"https://suq-demo.onrender.com/#organization"},"potentialAction":{"@type":"SearchAction","target":"https://suq-demo.onrender.com/search?q={search_term_string}","query-input":"required name=search_term_string"}}
          ]
        })}</script>
      </Helmet>
      <div className="space-y-10 pb-10">
        <section aria-label={t('home.search_title')} className="relative isolate overflow-hidden rounded-[28px] bg-gradient-to-br from-[#eef5ef] via-[#fbfaf6] to-[#f8eadc] p-5 sm:rounded-[32px] sm:p-8">
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[#c6e4d8]/80 sm:h-72 sm:w-72" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-7 top-16 h-40 w-40 rounded-full bg-[#8fc8b2]/45 sm:right-8 sm:top-10 sm:h-48 sm:w-48" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-20 h-44 w-44 rounded-full bg-[#f4d8c2]/75 sm:right-40" />
          <div aria-hidden="true" className="pointer-events-none absolute right-28 top-16 flex rotate-12 gap-2 sm:right-64 sm:top-20">
            <span className="h-7 w-1.5 rounded-full bg-[#e8b68e]/80" /><span className="mt-2 h-5 w-1.5 rounded-full bg-[#e8b68e]/70" /><span className="h-8 w-1.5 rounded-full bg-[#e8b68e]/60" />
          </div>
          <div className="relative z-10 max-w-3xl">
            <h1 className="mb-4 max-w-[18ch] text-2xl font-semibold leading-tight text-suqteal sm:text-4xl">{t('home.search_title')}</h1>
            <form onSubmit={(event) => { event.preventDefault(); navigate('/search?q=' + encodeURIComponent(searchQuery.trim())); }} className="flex flex-col gap-2 rounded-2xl bg-white/95 p-2 shadow-sm sm:flex-row">
              <label className="flex min-w-0 flex-1 items-center gap-3 px-3"><Search size={21} className="shrink-0 text-gray-400" aria-hidden="true" /><input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder={t('home.search_placeholder')} aria-label={t('home.search_placeholder')} className="min-w-0 flex-1 border-0 bg-transparent py-3 text-base text-gray-900 outline-none placeholder:text-gray-400 focus:ring-0" /></label>
              <button type="submit" className="btn-primary inline-flex items-center justify-center gap-2 px-6 py-3">{t('home.search_button')} <ArrowRight size={18} /></button>
            </form>
          </div>
        </section>

        <ListingRail id="picked-heading" title={t('home.picked_title')} subtitle={user && favorites.length ? t('home.picked_subtitle_personal') : t('home.picked_subtitle_fresh')} icon={Sparkles} listings={pickedVisible} loading={pickedLoading} emptyText={t('home.picked_empty')} to="/search?sort=popular" t={t} />

        <ListingRail id="viewed-heading" title={t('home.recently_viewed_title')} subtitle={t('home.recently_viewed_subtitle')} icon={Eye} listings={viewedVisible} loading={false} emptyText={t('home.recently_viewed_empty')} to="/search" t={t} />

        <ListingRail
          id="nearby-heading"
          title={nearbyCoordinates || user?.location ? t('home.popular_near_title') : t('home.popular_malta_title')}
          subtitle={nearbyCoordinates ? t('home.popular_current_subtitle') : user?.location || t('home.popular_malta_subtitle')}
          icon={MapPin}
          listings={popularVisible}
          loading={popularLoading}
          emptyText={(nearbyCoordinates || user?.location ? t('home.popular_near_empty') : t('home.popular_empty'))} error={popularLoadError}
          action={{ label: nearbyCoordinates ? t('home.refresh_location') : t('home.use_location'), onClick: requestNearbyLocation, disabled: popularLoading }}
          notice={nearbyError}
          to="/search?sort=popular"
          t={t}
        />

        <section aria-labelledby="categories-heading">
          <div className="mb-5 flex items-end justify-between gap-4"><div><p className="mb-1 text-sm font-medium text-gray-500">{t('home.categories_subtitle')}</p><h2 id="categories-heading" className="text-2xl font-semibold tracking-tight text-gray-900">{t('home.categories_title')}</h2></div><Link to="/categories" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-maltablue hover:underline">{t('home.all_listings')} <ArrowRight size={16} /></Link></div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4">{CATEGORIES.map((category) => <CategoryCard key={category.slug} category={{ ...category, name: categoryName(category.slug, category.name) }} count={categoryCounts[category.slug] || 0} image={category.image} />)}</div>
        </section>

        <section aria-labelledby="recent-heading">
          <div className="mb-5 flex items-end justify-between gap-4"><div><p className="mb-1 text-sm font-medium text-gray-500">{t('home.recent_subtitle')}</p><h2 id="recent-heading" className="text-2xl font-semibold tracking-tight text-gray-900">{t('home.recent_title')}</h2></div><Link to="/search" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-maltablue hover:underline">{t('home.see_all')} <ArrowRight size={16} /></Link></div>
          {loading ? <ListingGridSkeleton count={4} columns="sm:grid-cols-2 lg:grid-cols-4" /> : loadError ? <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-600">{t('home.load_error')} </p> : listings.length ? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{listings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}</div> : <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-600">{t('home.empty')}</p>}
        </section>

        <section aria-labelledby="featured-heading">
          <div className="mb-5 flex items-end justify-between gap-4"><div><p className="mb-1 text-sm font-medium text-gray-500">{t('home.featured_subtitle')}</p><h2 id="featured-heading" className="text-2xl font-semibold tracking-tight text-gray-900">{t('home.featured_title')}</h2></div><Link to="/search?sort=popular" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-maltablue hover:underline">{t('home.see_all')} <ArrowRight size={16} /></Link></div>
          {featuredLoading ? <ListingGridSkeleton count={4} columns="sm:grid-cols-2 lg:grid-cols-4" /> : featuredLoadError ? <ErrorState title="Featured listings unavailable" description={t('home.popular_load_error')} onRetry={() => window.location.reload()} /> : featuredListings.length ? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{featuredListings.slice(0, 4).map((listing) => <ListingCard key={listing.id} listing={listing} />)}</div> : <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-600">{t('home.popular_empty')}</p>}
        </section>

        <section aria-labelledby="services-heading">
          <div className="mb-5 flex items-end justify-between gap-4"><div><p className="mb-1 text-sm font-medium text-gray-500">{t('home.services_subtitle')}</p><h2 id="services-heading" className="text-2xl font-semibold tracking-tight text-gray-900">{t('home.services_title')}</h2></div><Link to="/category/services" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-maltablue hover:underline">{t('home.see_all')} <ArrowRight size={16} /></Link></div>
          {servicesLoading ? <ListingGridSkeleton count={4} columns="sm:grid-cols-2 lg:grid-cols-4" /> : servicesLoadError ? <ErrorState title="Services unavailable" description={t('home.services_error')} onRetry={() => window.location.reload()} /> : serviceListings.length ? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{serviceListings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}</div> : <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-600">{t('home.services_empty')}</p>}
        </section>

        <section aria-labelledby="how-heading" className="rounded-3xl bg-[#f3f8f5] p-6 sm:p-8">
          <p className="mb-1 text-sm font-medium text-gray-500">{t('home.how_subtitle')}</p><h2 id="how-heading" className="mb-6 text-2xl font-semibold text-suqteal">{t('home.how_title')}</h2>
          <div className="grid gap-6 sm:grid-cols-3"><div><Search className="mb-3 text-suqteal" size={26} /><h3 className="font-semibold text-gray-900">{t('home.how_find_title')}</h3><p className="mt-1 text-sm leading-6 text-gray-600">{t('home.how_find_text')}</p></div><div><MessageCircle className="mb-3 text-suqteal" size={26} /><h3 className="font-semibold text-gray-900">{t('home.how_chat_title')}</h3><p className="mt-1 text-sm leading-6 text-gray-600">{t('home.how_chat_text')}</p></div><div><Users className="mb-3 text-suqteal" size={26} /><h3 className="font-semibold text-gray-900">{t('home.how_meet_title')}</h3><p className="mt-1 text-sm leading-6 text-gray-600">{t('home.how_meet_text')}</p></div></div>
        </section>
        <section aria-labelledby="safety-heading" className="rounded-3xl border border-gray-200 bg-white p-6 sm:p-8"><div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-start gap-4"><ShieldCheck className="mt-1 shrink-0 text-suqteal" size={30} /><div><h2 id="safety-heading" className="text-2xl font-semibold text-gray-900">{t('home.safety_title')}</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600">{t('home.safety_text')}</p></div></div><Link to="/about" className="inline-flex w-full justify-center text-center items-center gap-2 font-semibold text-maltablue hover:underline sm:w-auto sm:shrink-0">{t('home.safety_link')} <ArrowRight size={17} /></Link></div></section>
        {!user && <section className="flex flex-col gap-5 rounded-2xl border border-gray-200 bg-white px-6 py-7 sm:flex-row sm:items-center sm:justify-between sm:px-8"><div><h2 className="text-xl font-semibold text-gray-900">{t('home.sell_title')}</h2><p className="mt-1 text-sm text-gray-600">{t('home.sell_description')}</p></div><Link to="/create-listing" className="btn-primary inline-flex items-center gap-2 self-start sm:self-auto">{t('nav.post_ad')} <ArrowRight size={18} /></Link></section>}
      </div>
    </>
  );
};

export default Home;
