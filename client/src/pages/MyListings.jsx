import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import {
  Plus, Trash2, List, Pencil, Eye, EyeOff, RefreshCw, BadgeCheck,
  Heart, MessageCircle, TrendingUp, BarChart3
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { PageCardSkeleton } from '../components/LoadingSkeletons';
import { ErrorState } from '../components/AsyncState';

const MetricCard = ({ icon: Icon, label, value, helper }) => (
  <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
    <div className="mb-3 flex items-center justify-between">
      <span className="text-sm font-medium text-gray-500">{label}</span>
      <span className="rounded-xl bg-teal-50 p-2 text-suqteal"><Icon size={18} /></span>
    </div>
    <div className="text-2xl font-bold tracking-tight text-gray-900">{Number(value || 0).toLocaleString()}</div>
    {helper && <p className="mt-1 text-xs text-gray-500">{helper}</p>}
  </div>
);

const listingActionBase = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 active:scale-[0.99]';
const listingActionStyles = {
  neutral: 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50 focus-visible:ring-gray-400',
  teal: 'border-emerald-100 bg-emerald-50/70 text-suqteal hover:border-emerald-200 hover:bg-emerald-50 focus-visible:ring-emerald-500',
  success: 'border-emerald-100 bg-emerald-50 text-emerald-800 hover:border-emerald-200 hover:bg-emerald-100 focus-visible:ring-emerald-500',
  muted: 'border-gray-200 bg-gray-50 text-gray-600 hover:border-gray-300 hover:bg-gray-100 focus-visible:ring-gray-400',
  danger: 'border-rose-100 bg-rose-50 text-rose-700 hover:border-rose-200 hover:bg-rose-100 focus-visible:ring-rose-500',
};

const MyListings = () => {
  const { t, formatCurrency, formatDate } = useLanguage();
  const fallbackImage = '/images/listings/listing-placeholder.svg';
  const handleImageError = (event) => {
    event.currentTarget.onerror = null;
    event.currentTarget.src = fallbackImage;
  };
  const navigate = useNavigate();
  const [listings, setListings] = useState([]);
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const loadListings = () => api.get('/listings/user/my-listings')
    .then((res) => {
      setListings(res.data.listings || []);
      setOverview(res.data.overview || null);
    });

  useEffect(() => {
    loadListings()
      .catch(() => { setLoadError(true); toast.error(t('myListings.load_failed')); })
      .finally(() => setLoading(false));
  }, []);

  const handleDelete = (id) => {
    if (!window.confirm(t('listing.confirm_delete'))) return;
    api.delete(`/listings/${id}`)
      .then(() => {
        toast.success(t('listing.deleted'));
        setListings((current) => current.filter((listing) => listing.id !== id));
        loadListings().catch(() => {});
      })
      .catch(() => toast.error(t('listing.delete_failed')));
  };

  const changeStatus = async (listing, status) => {
    try {
      const response = await api.patch(`/listings/${encodeURIComponent(listing.id)}/status`, { status });
      setListings((current) => current.map((item) => item.id === listing.id ? response.data.listing : item));
      await loadListings();
      toast.success(t(`myListings.status_${status}`));
    } catch (error) {
      toast.error(error.response?.data?.message || t('myListings.status_failed'));
    }
  };

  const renewListing = async (listing) => {
    try {
      const response = await api.post(`/listings/${encodeURIComponent(listing.id)}/renew`);
      setListings((current) => current.map((item) => item.id === listing.id ? response.data.listing : item));
      await loadListings();
      toast.success(t('myListings.renewed'));
    } catch (error) {
      toast.error(error.response?.data?.message || t('myListings.renew_failed'));
    }
  };

  const canRenew = (listing) => {
    if (!listing.expires_at || !['active', 'expired'].includes(listing.status)) return false;
    const expiresAt = new Date(listing.expires_at).getTime();
    const now = Date.now();
    return now >= expiresAt - (3 * 24 * 60 * 60 * 1000)
      && now < expiresAt + (3 * 24 * 60 * 60 * 1000);
  };

  const formatCondition = (condition) => t(`condition.${condition || 'used'}`);

  const performanceRate = overview?.total_views
    ? Math.round((overview.total_inquiries / overview.total_views) * 100)
    : 0;

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-gray-200" />
        <PageCardSkeleton count={6} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Seller dashboard</h1>
          <p className="mt-1 text-sm text-gray-500">Track how your listings are performing.</p>
        </div>
        <button className="btn-primary self-start sm:self-auto" onClick={() => navigate('/create-listing')}>
          <Plus size={20} className="mr-2" /> {t('myListings.new')}
        </button>
      </div>

      <section aria-label="Listing performance overview">
        <div className="mb-3 flex items-center gap-2">
          <BarChart3 size={19} className="text-suqteal" />
          <h2 className="text-lg font-semibold text-gray-900">Performance overview</h2>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard icon={List} label="Your listings" value={overview?.total_listings ?? listings.length} helper={`${overview?.active_listings ?? listings.filter((item) => item.status === 'active').length} currently active`} />
          <MetricCard icon={Eye} label="Total views" value={overview?.total_views ?? listings.reduce((sum, item) => sum + (Number(item.views) || 0), 0)} helper="Across your listings" />
          <MetricCard icon={Heart} label="Favourites" value={overview?.total_favorites ?? listings.reduce((sum, item) => sum + (Number(item.favorite_count) || 0), 0)} helper="Times buyers saved your ads" />
          <MetricCard icon={MessageCircle} label="Inquiries" value={overview?.total_inquiries ?? listings.reduce((sum, item) => sum + (Number(item.inquiry_count) || 0), 0)} helper="Unique conversations started" />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3">
          <div className="flex items-center gap-2 text-sm text-gray-700">
            <TrendingUp size={17} className="text-suqteal" />
            <span className="font-medium">Inquiry rate</span>
            <span className="text-gray-500">  views that turn into conversations</span>
          </div>
          <span className="text-lg font-bold text-gray-900">{performanceRate}%</span>
        </div>
      </section>

      <div className="flex items-center justify-between border-b border-gray-200 pb-2">
        <h2 className="text-lg font-semibold text-gray-900">{t('myListings.title')}</h2>
        <span className="text-sm text-gray-500">{listings.length} listings</span>
      </div>

      {loadError ? (<ErrorState title="Your listings could not load" description={t('myListings.load_failed')} onRetry={() => { setLoading(true); setLoadError(false); loadListings().catch(() => setLoadError(true)).finally(() => setLoading(false)); }} />) : listings.length === 0 ? (
        <div className="py-16 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gray-100">
            <List size={32} className="text-gray-400" />
          </div>
          <h3 className="mb-2 text-lg font-semibold text-gray-900">{t('myListings.empty_title')}</h3>
          <p className="mb-6 text-gray-600">{t('myListings.empty_description')}</p>
          <button className="btn-primary" onClick={() => navigate('/create-listing')}>
            {t('myListings.create_first')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {listings.map((listing) => (
            <div key={listing.id} className="card p-4">
              <div className="relative mb-4 h-40 overflow-hidden rounded-lg">
                <img
                  src={listing.images && listing.images.length > 0 ? listing.images[0] : fallbackImage}
                  alt={listing.title}
                  loading="lazy"
                  decoding="async"
                  onError={handleImageError}
                  className="h-full w-full object-cover"
                />
                <div className="absolute right-2 top-2 rounded bg-black/50 px-2 py-1 text-xs font-medium text-white">
                  {formatCondition(listing.condition)}
                </div>
                {listing.status === 'sold' && (
                  <div className="absolute left-2 top-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold tracking-wide text-emerald-800 shadow-sm">
                    <BadgeCheck size={13} /> {t('profile.listing_sold')}
                  </div>
                )}
                {['removed', 'unavailable', 'expired'].includes(listing.status) && (
                  <div className="absolute left-2 top-2 rounded-full bg-gray-800 px-2 py-1 text-xs font-semibold text-white">
                    {t(`myListings.status_${listing.status}`)}
                  </div>
                )}
              </div>

              {['unavailable', 'expired', 'removed'].includes(listing.status) ? (
                <h3 className="mb-1 line-clamp-2 font-semibold text-gray-900">{listing.title}</h3>
              ) : (
                <button type="button" onClick={() => navigate(`/listings/${listing.id}`)} className="mb-1 w-full text-left">
                  <h3 className="line-clamp-2 font-semibold text-gray-900 hover:text-maltablue">{listing.title}</h3>
                </button>
              )}
              <p className="mb-3 text-sm text-gray-600">
                {listing.price ? formatCurrency(listing.price) : t('listing.price_on_request')}
              </p>

              <div className="mb-3 grid grid-cols-3 divide-x divide-gray-100 rounded-xl bg-gray-50 py-3">
                <div className="px-2 text-center">
                  <Eye size={16} className="mx-auto mb-1 text-gray-400" />
                  <div className="text-base font-bold text-gray-900">{Number(listing.views || 0).toLocaleString()}</div>
                  <div className="text-xs text-gray-500">Views</div>
                </div>
                <div className="px-2 text-center">
                  <Heart size={16} className="mx-auto mb-1 text-rose-500" />
                  <div className="text-base font-bold text-gray-900">{Number(listing.favorite_count || 0).toLocaleString()}</div>
                  <div className="text-xs text-gray-500">Favourites</div>
                </div>
                <div className="px-2 text-center">
                  <MessageCircle size={16} className="mx-auto mb-1 text-suqteal" />
                  <div className="text-base font-bold text-gray-900">{Number(listing.inquiry_count || 0).toLocaleString()}</div>
                  <div className="text-xs text-gray-500">Inquiries</div>
                </div>
              </div>

              <div className="mb-4 flex items-center justify-between text-xs text-gray-500">
                <span>{formatDate(new Date(listing.created_at))}</span>
                {listing.status === 'sold' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold capitalize text-emerald-800">
                    <BadgeCheck size={12} /> {t('profile.listing_sold')}
                  </span>
                ) : (
                  <span className="capitalize">{listing.status}</span>
                )}
              </div>
              {listing.expires_at && ['active', 'expired'].includes(listing.status) && (
                <p className="mb-3 text-xs text-gray-500">
                  {listing.status === 'expired' ? t('myListings.expired_on') : t('myListings.expires_on')}
                  {' '}{formatDate(new Date(listing.expires_at))}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                {!['unavailable', 'expired', 'removed'].includes(listing.status) && (
                  <button type="button" onClick={() => navigate(`/listings/${listing.id}`)} className={`${listingActionBase} ${listingActionStyles.neutral}`}>
                    <Eye size={16} /> {t('myListings.view')}
                  </button>
                )}
                {['active', 'unavailable'].includes(listing.status) && (
                  <button type="button" onClick={() => navigate(`/edit-listing/${listing.id}`)} className={`${listingActionBase} ${listingActionStyles.neutral}`}>
                    <Pencil size={16} /> {t('myListings.edit')}
                  </button>
                )}
                {canRenew(listing) && (
                  <button type="button" onClick={() => renewListing(listing)} className={`${listingActionBase} border-amber-100 bg-amber-50 text-amber-800 hover:border-amber-200 hover:bg-amber-100 focus-visible:ring-amber-500`}>
                    <RefreshCw size={16} /> {t('myListings.renew')}
                  </button>
                )}
                {listing.status === 'active' && (
                  <>
                    <button type="button" onClick={() => changeStatus(listing, 'sold')} className={`${listingActionBase} ${listingActionStyles.success}`}>
                      <BadgeCheck size={16} /> {t('myListings.mark_sold')}
                    </button>
                    <button type="button" onClick={() => changeStatus(listing, 'unavailable')} className={`${listingActionBase} ${listingActionStyles.muted}`}>
                      <EyeOff size={16} /> {t('myListings.mark_unavailable')}
                    </button>
                  </>
                )}
                {listing.status === 'unavailable' && (
                  <>
                    <button type="button" onClick={() => changeStatus(listing, 'active')} className={`${listingActionBase} ${listingActionStyles.success}`}>
                      <Eye size={16} /> {t('myListings.mark_available')}
                    </button>
                    <button type="button" onClick={() => changeStatus(listing, 'sold')} className={`${listingActionBase} ${listingActionStyles.success}`}>
                      <BadgeCheck size={16} /> {t('myListings.mark_sold')}
                    </button>
                  </>
                )}
                {!['sold', 'expired'].includes(listing.status) && (
                  <button type="button" onClick={() => handleDelete(listing.id)} className={`${listingActionBase} ${listingActionStyles.danger} col-span-2`}>
                    <Trash2 size={16} /> {t('myListings.delete')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default MyListings;