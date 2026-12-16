import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import { Plus, Trash2, List, Pencil, Eye, EyeOff, RefreshCw, BadgeCheck } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { PageCardSkeleton } from '../components/LoadingSkeletons';

const MyListings = () => {
  const { t, formatCurrency, formatDate } = useLanguage();
  const fallbackImage = '/images/listings/listing-placeholder.svg';
  const handleImageError = (event) => {
    event.currentTarget.onerror = null;
    event.currentTarget.src = fallbackImage;
  };
  const navigate = useNavigate();
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/listings/user/my-listings')
      .then(res => {
        setListings(res.data.listings || []);
        setLoading(false);
      })
      .catch(() => {
        toast.error(t('myListings.load_failed'));
        setLoading(false);
      });
  }, []);

  const handleDelete = (id) => {
    if (!window.confirm(t('listing.confirm_delete'))) return;
    api.delete(`/listings/${id}`)
      .then(() => {
        toast.success(t('listing.deleted'));
        setListings((currentListings) => currentListings.filter((listing) => listing.id !== id));
      })
      .catch(() => toast.error(t('listing.delete_failed')));
  };

  const changeStatus = async (listing, status) => {
    try {
      const response = await api.patch(`/listings/${encodeURIComponent(listing.id)}/status`, { status });
      setListings((current) => current.map((item) => item.id === listing.id ? response.data.listing : item));
      toast.success(t(`myListings.status_${status}`));
    } catch (error) {
      toast.error(error.response?.data?.message || t('myListings.status_failed'));
    }
  };

  const renewListing = async (listing) => {
    try {
      const response = await api.post(`/listings/${encodeURIComponent(listing.id)}/renew`);
      setListings((current) => current.map((item) => item.id === listing.id ? response.data.listing : item));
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

  const formatCondition = (condition) => {
    return t(`condition.${condition || 'used'}`);
  };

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
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">{t('myListings.title')}</h1>
        <button className="btn-primary" onClick={() => navigate('/create-listing')}>
          <Plus size={20} className="mr-2" /> {t('myListings.new')}
        </button>
      </div>

      {listings.length === 0 ? (
        <div className="text-center py-16">
          <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mx-auto mb-4">
            <List size={32} className="text-gray-400" />
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">{t('myListings.empty_title')}</h3>
          <p className="text-gray-600 mb-6">{t('myListings.empty_description')}</p>
          <button className="btn-primary" onClick={() => navigate('/create-listing')}>
            {t('myListings.create_first')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {listings.map(listing => (
            <div key={listing.id} className="card p-4">
              <div className="relative h-40 overflow-hidden rounded-lg mb-4">
                <img
                  src={listing.images && listing.images.length > 0 ? listing.images[0] : fallbackImage}
                  alt={listing.title}
                  loading="lazy"
                  decoding="async"
                  onError={handleImageError}
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-2 right-2 bg-black/50 px-2 py-1 rounded text-xs text-white font-medium">
                  {formatCondition(listing.condition)}
                </div>
                {listing.status === 'sold' && (
                  <div className="absolute left-2 top-2 rounded-full bg-emerald-700 px-2 py-1 text-xs font-semibold text-white">
                    {t('profile.listing_sold')}
                  </div>
                )}
                {['removed', 'unavailable', 'expired'].includes(listing.status) && (
                  <div className="absolute left-2 top-2 rounded-full bg-gray-800 px-2 py-1 text-xs font-semibold text-white">
                    {t(`myListings.status_${listing.status}`)}
                  </div>
                )}
              </div>
              {['unavailable', 'expired', 'removed'].includes(listing.status) ? (
                <h3 className="mb-1 font-semibold text-gray-900 line-clamp-2">{listing.title}</h3>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate(`/listings/${listing.id}`)}
                  className="mb-1 w-full text-left"
                >
                  <h3 className="font-semibold text-gray-900 line-clamp-2 hover:text-maltablue">{listing.title}</h3>
                </button>
              )}
              <p className="text-sm text-gray-600 mb-3">
                {listing.price ? formatCurrency(listing.price) : t('listing.price_on_request')}
              </p>
              <div className="flex items-center justify-between text-xs text-gray-500 mb-4">
                <span>{formatDate(new Date(listing.created_at))}</span>
                <span>{t(listing.views === 1 ? 'myListings.view_one' : 'myListings.views', { count: listing.views })}</span>
              </div>
              {listing.expires_at && ['active', 'expired'].includes(listing.status) && (
                <p className="mb-3 text-xs text-gray-500">
                  {listing.status === 'expired' ? t('myListings.expired_on') : t('myListings.expires_on')}
                  {' '}{formatDate(new Date(listing.expires_at))}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {!['unavailable', 'expired', 'removed'].includes(listing.status) && (
                  <button
                    type="button"
                    onClick={() => navigate(`/listings/${listing.id}`)}
                    className="flex min-w-[6rem] flex-1 items-center justify-center gap-1 rounded-lg py-2 text-sm font-medium text-suqteal transition-colors hover:bg-emerald-50"
                  >
                    <Eye size={16} /> {t('myListings.view')}
                  </button>
                )}
                {['active', 'unavailable'].includes(listing.status) && (
                  <button
                    type="button"
                    onClick={() => navigate(`/edit-listing/${listing.id}`)}
                    className="flex min-w-[6rem] flex-1 items-center justify-center gap-1 rounded-lg py-2 text-sm font-medium text-suqteal transition-colors hover:bg-emerald-50"
                  >
                    <Pencil size={16} /> {t('myListings.edit')}
                  </button>
                )}
                {canRenew(listing) && (
                  <button
                    type="button"
                    onClick={() => renewListing(listing)}
                    className="flex min-w-[6rem] flex-1 items-center justify-center gap-1 rounded-lg bg-amber-50 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100"
                  >
                    <RefreshCw size={16} /> {t('myListings.renew')}
                  </button>
                )}
                {listing.status === 'active' && (
                  <>
                    <button
                      type="button"
                      onClick={() => changeStatus(listing, 'sold')}
                      className="flex min-w-[7rem] flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-50 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100"
                    >
                      <BadgeCheck size={16} /> {t('myListings.mark_sold')}
                    </button>
                    <button
                      type="button"
                      onClick={() => changeStatus(listing, 'unavailable')}
                      className="flex min-w-[7rem] flex-1 items-center justify-center gap-1 rounded-lg bg-gray-100 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200"
                    >
                      <EyeOff size={16} /> {t('myListings.mark_unavailable')}
                    </button>
                  </>
                )}
                {listing.status === 'unavailable' && (
                  <>
                    <button
                      type="button"
                      onClick={() => changeStatus(listing, 'active')}
                      className="flex min-w-[7rem] flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-50 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100"
                    >
                      <Eye size={16} /> {t('myListings.mark_available')}
                    </button>
                    <button
                      type="button"
                      onClick={() => changeStatus(listing, 'sold')}
                      className="flex min-w-[7rem] flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-50 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100"
                    >
                      <BadgeCheck size={16} /> {t('myListings.mark_sold')}
                    </button>
                  </>
                )}
                {!['sold', 'expired'].includes(listing.status) && (
                  <button
                    type="button"
                    onClick={() => handleDelete(listing.id)}
                    className="flex min-w-[6rem] flex-1 items-center justify-center gap-1 rounded-lg py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                  >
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