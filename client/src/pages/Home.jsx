import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Helmet } from 'react-helmet-async';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';
import ListingCard from '../components/ListingCard';
import CategoryCard from '../components/CategoryCard';
import { ListingGridSkeleton } from '../components/LoadingSkeletons';
import { ArrowRight, Search, ShieldCheck, MessageCircle, Users } from 'lucide-react';

const CATEGORIES = [
  // Category thumbnails use free Pexels photography; keep the images representative and distinct.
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

const Home = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { t, categoryName } = useLanguage();
  const [listings, setListings] = useState([]);
  const [popularListings, setPopularListings] = useState([]);
  const [serviceListings, setServiceListings] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [servicesLoading, setServicesLoading] = useState(true);
  const [servicesLoadError, setServicesLoadError] = useState(false);
  const [categoryCounts, setCategoryCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [popularLoading, setPopularLoading] = useState(true);
  const [popularLoadError, setPopularLoadError] = useState(false);
  const [loadError, setLoadError] = useState(false);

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
    api.get('/listings', { params: { sort: 'popular', limit: 4 } })
      .then((res) => setPopularListings(res.data.listings || []))
      .catch((error) => {
        console.error('Failed to load popular listings', error);
        setPopularLoadError(true);
      })
      .finally(() => setPopularLoading(false));
  }, []);

  useEffect(() => {
    api.get('/listings', { params: { category: 'services', sort: 'newest', limit: 4 } })
      .then((res) => setServiceListings(res.data.listings || []))
      .catch((error) => { console.error('Failed to load local services', error); setServicesLoadError(true); })
      .finally(() => setServicesLoading(false));
  }, []);

  const propertyCount = categoryCounts.property || 0;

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
      <div className="space-y-12 pb-10">
      <section aria-label={t('home.search_title')} className="rounded-3xl bg-gradient-to-br from-[#eef5f1] via-[#fbfaf6] to-[#f8f0db] p-5 sm:p-8">
        <h1 className="mb-4 text-2xl font-semibold text-suqteal sm:text-3xl">{t('home.search_title')}</h1>
        <form onSubmit={(event) => { event.preventDefault(); navigate('/search?q=' + encodeURIComponent(searchQuery.trim())); }} className="flex flex-col gap-2 rounded-2xl bg-white p-2 shadow-sm sm:flex-row">
          <label className="flex min-w-0 flex-1 items-center gap-3 px-3"><Search size={21} className="shrink-0 text-gray-400" aria-hidden="true" /><input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder={t('home.search_placeholder')} aria-label={t('home.search_placeholder')} className="min-w-0 flex-1 border-0 bg-transparent py-3 text-base text-gray-900 outline-none placeholder:text-gray-400 focus:ring-0" /></label>
          <button type="submit" className="btn-primary inline-flex items-center justify-center gap-2 px-6 py-3">{t('home.search_button')} <ArrowRight size={18} /></button>
        </form>
      </section>
      <section aria-labelledby="categories-heading">
        <div className="mb-5 flex items-end justify-between gap-4"><div><p className="mb-1 text-sm font-medium text-gray-500">{t('home.categories_subtitle')}</p><h2 id="categories-heading" className="text-2xl font-semibold tracking-tight text-gray-900">{t('home.categories_title')}</h2></div><Link to="/categories" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-maltablue hover:underline">{t('home.all_listings')} <ArrowRight size={16} /></Link></div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4">{CATEGORIES.map((category) => <CategoryCard key={category.slug} category={{ ...category, name: categoryName(category.slug, category.name) }} count={categoryCounts[category.slug] || 0} image={category.image} />)}</div>
      </section>
      <section aria-labelledby="recent-heading">
        <div className="mb-5 flex items-end justify-between gap-4"><div><p className="mb-1 text-sm font-medium text-gray-500">{t('home.recent_subtitle')}</p><h2 id="recent-heading" className="text-2xl font-semibold tracking-tight text-gray-900">{t('home.recent_title')}</h2></div><Link to="/search" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-maltablue hover:underline">{t('home.see_all')} <ArrowRight size={16} /></Link></div>
        {loading ? <ListingGridSkeleton count={4} columns="sm:grid-cols-2 lg:grid-cols-4" /> : loadError ? <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-600">{t('home.load_error')}</p> : listings.length ? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{listings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}</div> : <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-600">{t('home.empty')}</p>}
      </section>
      <section aria-labelledby="featured-heading">
        <div className="mb-5 flex items-end justify-between gap-4"><div><p className="mb-1 text-sm font-medium text-gray-500">{t('home.featured_subtitle')}</p><h2 id="featured-heading" className="text-2xl font-semibold tracking-tight text-gray-900">{t('home.featured_title')}</h2></div><Link to="/search?sort=popular" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-maltablue hover:underline">{t('home.see_all')} <ArrowRight size={16} /></Link></div>
        {popularLoading ? <ListingGridSkeleton count={4} columns="sm:grid-cols-2 lg:grid-cols-4" /> : popularLoadError ? <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-600">{t('home.popular_load_error')}</p> : popularListings.length ? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{popularListings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}</div> : <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-600">{t('home.popular_empty')}</p>}
      </section>
      <section aria-labelledby="services-heading">
        <div className="mb-5 flex items-end justify-between gap-4"><div><p className="mb-1 text-sm font-medium text-gray-500">{t('home.services_subtitle')}</p><h2 id="services-heading" className="text-2xl font-semibold tracking-tight text-gray-900">{t('home.services_title')}</h2></div><Link to="/category/services" className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-maltablue hover:underline">{t('home.see_all')} <ArrowRight size={16} /></Link></div>
        {servicesLoading ? <ListingGridSkeleton count={4} columns="sm:grid-cols-2 lg:grid-cols-4" /> : servicesLoadError ? <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-600">{t('home.services_error')}</p> : serviceListings.length ? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{serviceListings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}</div> : <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-600">{t('home.services_empty')}</p>}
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
