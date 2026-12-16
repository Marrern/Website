import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import { useLanguage } from '../context/LanguageContext';
import UserReviews from '../components/UserReviews';
import {
  CalendarDays,
  Bookmark,
  Edit,
  Eye,
  Heart,
  List,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
  User,
  Camera,
  Image,
  DollarSign,
  ShoppingBag,
} from 'lucide-react';

const Profile = () => {
  const { t, formatCurrency, formatDate } = useLanguage();
  const { user, favorites, logout, updateUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [listings, setListings] = useState([]);
  const [savedSearches, setSavedSearches] = useState([]);
  const [reviewProfile, setReviewProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [phoneVerificationRequested, setPhoneVerificationRequested] = useState(false);
  const [phoneVerificationPhone, setPhoneVerificationPhone] = useState('');
  const [phoneVerificationCode, setPhoneVerificationCode] = useState('');
  const [phoneVerificationLoading, setPhoneVerificationLoading] = useState(false);
  const [salesStats, setSalesStats] = useState({ total_sales: 0, total_revenue: 0, total_purchases: 0, total_spent: 0 });
  const [salesStatsLoading, setSalesStatsLoading] = useState(true);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [bannerUploading, setBannerUploading] = useState(false);
  const bannerFileInputRef = useRef(null);
  const [formData, setFormData] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    location: user?.location || '',
    bio: user?.bio || '',
    phone_visible: Boolean(user?.phone_visible),
    email_visible: Boolean(user?.email_visible),
    location_visible: user?.location_visible !== 0,
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user) return;
    setFormData({
      name: user.name || '',
      phone: user.phone || '',
      location: user.location || '',
      bio: user.bio || '',
      phone_visible: Boolean(user.phone_visible),
      email_visible: Boolean(user.email_visible),
      location_visible: user.location_visible !== 0,
    });
    api.get('/listings/user/my-listings')
      .then((response) => setListings(response.data.listings || []))
      .catch(() => toast.error(t('profile.load_failed')))
      .finally(() => setProfileLoading(false));
    api.get(`/users/${user.id}`)
      .then((response) => setReviewProfile(response.data))
      .catch(() => toast.error(t('profile.load_reviews_failed')));
    api.get('/users/saved-searches')
      .then((response) => setSavedSearches(response.data.savedSearches || []))
      .catch(() => toast.error(t('savedSearch.load_failed')));
    api.get(`/users/${user.id}/sales-stats`)
      .then((response) => setSalesStats(response.data))
      .catch(() => {})
      .finally(() => setSalesStatsLoading(false));
  }, [user]);

  const handleChange = (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setFormData({ ...formData, [event.target.name]: value });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    try {
      const response = await api.put('/users/profile', formData);
      updateUser(response.data.user);
      if (response.data.user.phone !== user.phone) {
        setPhoneVerificationRequested(false);
        setPhoneVerificationPhone('');
        setPhoneVerificationCode('');
      }
      toast.success(t('profile.updated'));
      setEditing(false);
    } catch (error) {
      toast.error(error.response?.data?.message || t('profile.update_failed'));
    } finally {
      setLoading(false);
    }
  };

  const startPhoneVerification = async () => {
    if (!user?.phone) {
      setEditing(true);
      return;
    }

    setPhoneVerificationLoading(true);
    try {
      const response = await api.post('/users/phone-verification/start', { phone: user.phone });
      setPhoneVerificationPhone(response.data.phone);
      setPhoneVerificationRequested(true);
      setPhoneVerificationCode('');
      toast.success(t('profile.phone_code_sent'));
    } catch (error) {
      const response = error.response?.data;
      if (response?.code === 'PHONE_VERIFICATION_COOLDOWN') {
        toast.error(t('profile.phone_cooldown', { seconds: response.retryAfterSeconds }));
      } else {
        toast.error(response?.message || t('profile.phone_verification_failed'));
      }
    } finally {
      setPhoneVerificationLoading(false);
    }
  };

  const confirmPhoneVerification = async (event) => {
    event.preventDefault();
    setPhoneVerificationLoading(true);
    try {
      const response = await api.post('/users/phone-verification/confirm', {
        phone: phoneVerificationPhone,
        code: phoneVerificationCode.trim(),
      });
      updateUser(response.data.user);
      setPhoneVerificationRequested(false);
      setPhoneVerificationPhone('');
      setPhoneVerificationCode('');
      toast.success(t('profile.phone_verified'));
    } catch (error) {
      toast.error(error.response?.data?.message || t('profile.phone_verification_failed'));
    } finally {
      setPhoneVerificationLoading(false);
    }
  };

  const cancelEditing = () => {
    setFormData({
      name: user?.name || '',
      phone: user?.phone || '',
      location: user?.location || '',
      bio: user?.bio || '',
      phone_visible: Boolean(user?.phone_visible),
      email_visible: Boolean(user?.email_visible),
      location_visible: user?.location_visible !== 0,
    });
    setEditing(false);
  };

  const removeSavedSearch = async (id) => {
    try {
      await api.delete(`/users/saved-searches/${encodeURIComponent(id)}`);
      setSavedSearches((current) => current.filter((savedSearch) => savedSearch.id !== id));
      toast.success(t('savedSearch.removed'));
    } catch (error) {
      toast.error(error.response?.data?.message || t('savedSearch.remove_failed'));
    }
  };

  const handleAvatarUpload = async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      input.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image must be less than 5MB');
      input.value = '';
      return;
    }

    setAvatarUploading(true);
    try {
      // Resize and compress before sending. The API stores the image in the
      // user's avatar field, which has a 1 MB request-data limit.
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read the selected image'));
        reader.onload = () => {
          const image = new window.Image();
          image.onerror = () => reject(new Error('Could not decode the selected image'));
          image.onload = () => {
            const maxDimension = 512;
            const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
            const context = canvas.getContext('2d');
            if (!context) {
              reject(new Error('Image processing is unavailable in this browser'));
              return;
            }
            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(image, 0, 0, canvas.width, canvas.height);

            let quality = 0.82;
            let compressed = canvas.toDataURL('image/jpeg', quality);
            while (compressed.length > 900000 && quality > 0.5) {
              quality -= 0.08;
              compressed = canvas.toDataURL('image/jpeg', quality);
            }
            if (compressed.length > 950000) {
              reject(new Error('This image could not be compressed enough. Please choose a smaller image.'));
              return;
            }
            resolve(compressed);
          };
          image.src = reader.result;
        };
        reader.readAsDataURL(file);
      });

      const response = await api.post('/users/profile/avatar', { avatar: dataUrl });
      updateUser(response.data.user);
      setReviewProfile((current) => current ? { ...current, user: { ...current.user, avatar: response.data.user.avatar } } : current);
      toast.success('Profile picture updated');
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || 'Failed to update profile picture');
    } finally {
      setAvatarUploading(false);
      input.value = '';
    }
  };

  const handleBannerUpload = async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      input.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('Banner image must be less than 10MB');
      input.value = '';
      return;
    }

    setBannerUploading(true);
    try {
      // Keep banner uploads completely separate from avatar uploads and
      // compress them to fit the API's 1 MB data-URL limit.
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read the selected banner'));
        reader.onload = () => {
          const image = new window.Image();
          image.onerror = () => reject(new Error('Could not decode the selected banner'));
          image.onload = () => {
            const maxDimension = 1600;
            const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
            const context = canvas.getContext('2d');
            if (!context) {
              reject(new Error('Image processing is unavailable in this browser'));
              return;
            }
            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(image, 0, 0, canvas.width, canvas.height);

            let quality = 0.82;
            let compressed = canvas.toDataURL('image/jpeg', quality);
            while (compressed.length > 900000 && quality > 0.45) {
              quality -= 0.08;
              compressed = canvas.toDataURL('image/jpeg', quality);
            }
            if (compressed.length > 950000) {
              reject(new Error('This banner could not be compressed enough. Please choose a smaller image.'));
              return;
            }
            resolve(compressed);
          };
          image.src = reader.result;
        };
        reader.readAsDataURL(file);
      });

      const response = await api.post('/users/profile/banner', { banner: dataUrl });
      updateUser(response.data.user);
      toast.success('Banner updated');
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || 'Failed to update banner');
    } finally {
      setBannerUploading(false);
      input.value = '';
    }
  };

  const stats = [
    {
      icon: List,
      value: profileLoading ? '—' : listings.length,
      label: t('profile.listings'),
      bg: 'border-emerald-100 bg-emerald-50',
      iconColor: 'text-maltablue',
    },
    {
      icon: Eye,
      value: listings.reduce((total, listing) => total + (listing.views || 0), 0),
      label: t('profile.views'),
      bg: 'border-amber-100 bg-amber-50',
      iconColor: 'text-amber-600',
    },
    {
      icon: ShoppingBag,
      value: salesStatsLoading ? '—' : salesStats.total_sales,
      label: t('profile.total_sales'),
      bg: 'border-emerald-100 bg-emerald-50',
      iconColor: 'text-suqemerald',
    },
    {
      icon: ShoppingBag,
      value: salesStatsLoading ? '—' : salesStats.total_purchases,
      label: t('profile.total_purchases'),
      bg: 'border-blue-100 bg-blue-50',
      iconColor: 'text-blue-600',
    },
    {
      icon: DollarSign,
      value: salesStatsLoading ? '—' : formatCurrency(salesStats.total_spent),
      label: t('profile.total_spent'),
      bg: 'border-indigo-100 bg-indigo-50',
      iconColor: 'text-indigo-600',
    },
  ];

  const renderStatIcon = (Icon, colorClass) => (
    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/80 backdrop-blur-sm shadow-sm">
      <Icon size={20} className={colorClass} />
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-maltablue">{t('profile.dashboard')}</p>
          <h1 className="mt-1 text-3xl font-bold text-gray-900">{t('profile.title')}</h1>
        </div>
        {editing ? (
          <button type="button" onClick={cancelEditing} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
            {t('profile.cancel')}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="btn-primary flex items-center gap-2 px-4 py-2"
          >
            {t('profile.edit')} <Edit size={16} />
          </button>
        )}
      </div>

<section className="relative rounded-2xl border border-gray-200 bg-white shadow-sm">
        {/* Banner background */}
        <div className="relative h-56 rounded-t-2xl">
          {user?.banner ? (
            <div className="absolute inset-0 bg-cover bg-center rounded-t-2xl" style={{ backgroundImage: `url(${user.banner})` }} />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 rounded-t-2xl flex items-center justify-center">
              <span className="text-5xl lg:text-7xl font-black text-white/90 drop-shadow-lg tracking-wider">SUQ</span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-black/10 to-transparent rounded-t-2xl" />
          
          {/* Change/Add banner button - icon only, positioned on banner */}
          <input
            ref={(element) => { bannerFileInputRef.current = element; }}
            type="file"
            accept="image/*"
            onChange={handleBannerUpload}
            className="hidden"
            id="banner-upload"
            disabled={bannerUploading}
          />
          <button
            type="button"
            onClick={() => bannerFileInputRef.current?.click()}
            disabled={bannerUploading}
            className="absolute bottom-4 right-4 z-10 rounded-full bg-white p-2.5 text-maltablue shadow-xl hover:bg-gray-100 disabled:opacity-50 transition-all duration-200 hover:scale-110"
            aria-label={user?.banner ? 'Change banner' : 'Add banner'}
          >
            <Image size={20} />
          </button>
        </div>

        {/* Profile content with avatar overlapping banner */}
        <div className="relative -mt-16 px-6 pb-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div className="relative z-10">
              <label className="cursor-pointer group flex items-end">
                {user?.avatar ? (
                  <img
                    src={user.avatar}
                    alt={`${user.name} profile`}
                    className="h-32 w-32 rounded-2xl border-4 border-white object-cover shadow-2xl ring-2 ring-white/50 transition-transform duration-200 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-32 w-32 items-center justify-center rounded-2xl border-4 border-white bg-white text-maltablue shadow-2xl ring-2 ring-white/50">
                    <span className="text-5xl font-black">{user?.name?.charAt(0)?.toUpperCase() || 'U'}</span>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                  id="avatar-upload"
                  disabled={avatarUploading}
                />
                <button
                  type="button"
                  onClick={() => document.getElementById('avatar-upload').click()}
                  disabled={avatarUploading}
                  className="ml-2 mb-1 rounded-full bg-white p-2.5 text-maltablue shadow-xl hover:bg-gray-100 disabled:opacity-50 transition-all duration-200 hover:scale-110"
                  aria-label="Change profile picture"
                >
                  <Camera size={18} />
                </button>
              </label>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-6 flex-1 sm:ml-10">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-3xl font-bold text-gray-900">{user?.name}</h2>
                  {user?.is_verified ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
                      <ShieldCheck size={14} /> {t('profile.verified')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100/60 px-3 py-1 text-xs font-medium text-gray-500">
                      <ShieldCheck size={14} /> {t('profile.not_verified')}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-lg text-gray-600">{user?.bio || t('profile.marketplace_member')}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-2 rounded-full bg-gray-100 px-4 py-2.5 text-sm font-medium text-gray-700">
                  <CalendarDays size={16} className="text-maltablue" />
                  {user?.created_at
                    ? t('profile.member_since', { date: formatDate(new Date(user.created_at), { year: 'numeric', month: 'long' }) })
                    : t('profile.member')}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,0.55fr)]">
        {editing ? (
          <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-5 text-lg font-bold text-gray-900">{t('profile.edit_details')}</h2>
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="profile-name" className="mb-1 block text-sm font-medium text-gray-700">{t('profile.name')}</label>
                  <input id="profile-name" name="name" type="text" required className="input" value={formData.name} onChange={handleChange} />
                </div>
                <div>
                  <label htmlFor="profile-phone" className="mb-1 block text-sm font-medium text-gray-700">{t('profile.phone')}</label>
                  <input id="profile-phone" name="phone" type="tel" className="input" value={formData.phone} onChange={handleChange} placeholder="+356 7xxx xxxx" />
                </div>
              </div>
              <div>
                <label htmlFor="profile-location" className="mb-1 block text-sm font-medium text-gray-700">{t('profile.location')}</label>
                <input id="profile-location" name="location" type="text" className="input" value={formData.location} onChange={handleChange} placeholder="Sliema, Malta" />
              </div>
              <fieldset className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                <legend className="px-1 text-sm font-semibold text-gray-900">{t('profile.visibility')}</legend>
                <p className="mb-3 text-xs text-gray-500">{t('profile.visibility_help')}</p>
                <div className="space-y-3">
                  <label className="flex items-center justify-between gap-4 rounded-lg bg-white px-3 py-3">
                    <span className="flex items-center gap-2 text-sm text-gray-700">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white shadow-sm">
                        <Mail size={16} className="text-maltablue" />
                      </div>
                      {t('profile.show_email')}
                    </span>
                    <input name="email_visible" type="checkbox" checked={formData.email_visible} onChange={handleChange} className="h-4 w-4 accent-suqteal" />
                  </label>
                  <label className="flex items-center justify-between gap-4 rounded-lg bg-white px-3 py-3">
                    <span className="flex items-center gap-2 text-sm text-gray-700">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white shadow-sm">
                        <Phone size={16} className="text-maltablue" />
                      </div>
                      {t('profile.show_phone')}
                    </span>
                    <input name="phone_visible" type="checkbox" checked={formData.phone_visible} onChange={handleChange} className="h-4 w-4 accent-suqteal" />
                  </label>
                  <label className="flex items-center justify-between gap-4 rounded-lg bg-white px-3 py-3">
                    <span className="flex items-center gap-2 text-sm text-gray-700">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white shadow-sm">
                        <MapPin size={16} className="text-maltablue" />
                      </div>
                      {t('profile.show_location')}
                    </span>
                    <input name="location_visible" type="checkbox" checked={formData.location_visible} onChange={handleChange} className="h-4 w-4 accent-suqteal" />
                  </label>
                </div>
              </fieldset>
              <div>
                <label htmlFor="profile-bio" className="mb-1 block text-sm font-medium text-gray-700">{t('profile.bio')}</label>
                <textarea id="profile-bio" name="bio" rows={4} maxLength={280} className="input" value={formData.bio} onChange={handleChange} placeholder={t('profile.bio_placeholder')} />
                <p className="mt-1 text-right text-xs text-gray-400">{formData.bio.length}/280</p>
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full py-3">
                {loading ? t('profile.saving') : t('profile.save')}
              </button>
            </form>
          </section>
        ) : (
          <section className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {stats.map((stat, index) => (
                <div key={index} className={`rounded-2xl border ${stat.bg} p-4`}>
                  <div className="flex items-center justify-center mb-3">
                    {renderStatIcon(stat.icon, stat.iconColor)}
                  </div>
                  <p className="text-2xl font-black text-gray-900 text-center">{stat.value}</p>
                  <p className="text-xs font-medium text-gray-600 text-center">{stat.label}</p>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-bold text-gray-900">{t('profile.recent_listings')}</h2>
                <Link to="/my-listings" className="text-sm font-medium text-maltablue hover:underline">{t('profile.view_all')}</Link>
              </div>
              {profileLoading ? (
                <div className="h-24 animate-pulse rounded-xl bg-gray-100" />
              ) : listings.length === 0 ? (
                <div className="rounded-xl border border-dashed border-gray-300 py-8 text-center">
                  <div className="flex h-12 w-12 mx-auto items-center justify-center rounded-xl bg-gray-100">
                    <Plus size={24} className="text-gray-500" />
                  </div>
                  <p className="mt-2 text-sm text-gray-600">{t('profile.next_sale')}</p>
                  <Link to="/create-listing" className="mt-3 inline-block text-sm font-semibold text-maltablue">{t('profile.create_listing')}</Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {listings.slice(0, 3).map((listing) => (
                    <Link key={listing.id} to={`/listings/${listing.id}`} className="flex items-center gap-3 rounded-xl border border-gray-100 p-2 transition-colors hover:border-emerald-200 hover:bg-emerald-50/40">
                      <img src={listing.images?.[0] || 'https://images.unsplash.com/photo-1615941893148-f2e69edd8cc4?w=200'} alt="" className="h-14 w-14 rounded-lg object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-gray-900">{listing.title}</p>
                        <p className="mt-1 text-sm font-bold text-maltablue">
                          {listing.price ? formatCurrency(listing.price) : t('listing.price_on_request')}
                        </p>
                      </div>
                      <span className="text-xs text-gray-500">
                        {t(listing.views === 1 ? 'myListings.view_one' : 'myListings.views', { count: listing.views || 0 })}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
            {reviewProfile && (
              <UserReviews
                rating={reviewProfile.user.rating}
                reviewCount={reviewProfile.user.review_count}
                reviews={reviewProfile.reviews}
              />
            )}
          </section>
        )}

        <aside className="space-y-4">
          {!user?.is_verified && (
            <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
              <div className="flex items-center gap-2 text-emerald-900">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white shadow-sm">
                  <ShieldCheck size={19} className="text-emerald-700" />
                </div>
                <h2 className="font-bold">{t('profile.phone_verification_title')}</h2>
              </div>
              <p className="mt-2 text-sm text-emerald-900/80">{t('profile.phone_verification_help')}</p>
              {!user?.phone ? (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="btn-primary mt-4 w-full py-2"
                >
                  {t('profile.add_phone')}
                </button>
              ) : phoneVerificationRequested ? (
                <form onSubmit={confirmPhoneVerification} className="mt-4 space-y-3">
                  <p className="text-sm text-emerald-900">
                    {t('profile.phone_code_sent_to', { phone: phoneVerificationPhone })}
                  </p>
                  <label htmlFor="phone-verification-code" className="block text-sm font-medium text-gray-700">
                    {t('profile.phone_code_label')}
                  </label>
                  <input
                    id="phone-verification-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={10}
                    required
                    className="input"
                    value={phoneVerificationCode}
                    onChange={(event) => setPhoneVerificationCode(event.target.value)}
                  />
                  <button type="submit" disabled={phoneVerificationLoading} className="btn-primary w-full py-2">
                    {t('profile.phone_code_verify')}
                  </button>
                  <button
                    type="button"
                    disabled={phoneVerificationLoading}
                    onClick={startPhoneVerification}
                    className="w-full text-sm font-medium text-maltablue hover:underline disabled:opacity-50"
                  >
                    {t('profile.phone_code_resend')}
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  disabled={phoneVerificationLoading}
                  onClick={startPhoneVerification}
                  className="btn-primary mt-4 w-full py-2 disabled:opacity-50"
                >
                  {t('profile.phone_code_send')}
                </button>
              )}
            </section>
          )}
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="mb-4 font-bold text-gray-900">{t('profile.contact_details')}</h2>
            <div className="space-y-3">
              <div className="flex items-center gap-3 text-sm text-gray-700"><Mail size={18} className="shrink-0 text-maltablue" /><span className="truncate">{user?.email}</span></div>
              {user?.phone && <div className="flex items-center gap-3 text-sm text-gray-700"><Phone size={18} className="shrink-0 text-maltablue" /><span>{user.phone}</span></div>}
              {user?.location && <div className="flex items-center gap-3 text-sm text-gray-700"><MapPin size={18} className="shrink-0 text-maltablue" /><span>{user.location}</span></div>}
            </div>
          </section>
          <section className="rounded-2xl border border-gray-200 bg-white p-3 shadow-sm">
            <Link to="/create-listing" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-gray-800 hover:bg-emerald-50 hover:text-suqteal">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-suqteal"><Plus size={18} /></span>
              {t('profile.post_new')}
            </Link>
            <Link to="/messages" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-gray-800 hover:bg-emerald-50 hover:text-suqteal">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-suqteal"><MessageCircle size={18} /></span>
              {t('profile.open_messages')}
            </Link>
            <Link to="/favorites" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-gray-800 hover:bg-rose-50 hover:text-rose-700">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-600"><Heart size={18} /></span>
              <span className="flex-1">{t('profile.open_favorites')}</span>
              <span className="text-xs text-gray-500">{favorites.length}</span>
            </Link>
            {(user?.is_admin || user?.is_owner) && (
              <Link to="/admin" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-gray-800 hover:bg-amber-50 hover:text-amber-800">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-700"><ShieldCheck size={18} /></span>
                {t('admin.open')}
              </Link>
            )}
            <button type="button" onClick={logout} className="mt-2 w-full rounded-xl border-t border-gray-100 py-3 text-sm font-semibold text-red-600 hover:bg-red-50">
              {t('profile.sign_out')}
            </button>
          </section>
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 flex items-center gap-2 font-bold text-gray-900">
              <Bookmark size={18} className="text-suqteal" /> {t('savedSearch.title')}
            </h2>
            {savedSearches.length === 0 ? (
              <p className="text-sm text-gray-500">{t('savedSearch.empty')}</p>
            ) : (
              <ul className="space-y-2">
                {savedSearches.map((savedSearch) => {
                  const search = new URLSearchParams(savedSearch.filters).toString();
                  return (
                    <li key={savedSearch.id} className="flex items-center gap-2 rounded-lg border border-gray-100 p-2">
                      <Link
                        to={`/search${search ? `?${search}` : ''}`}
                        className="min-w-0 flex-1 truncate text-sm font-medium text-maltablue hover:underline"
                      >
                        {savedSearch.name}
                      </Link>
                      <button
                        type="button"
                        onClick={() => removeSavedSearch(savedSearch.id)}
                        aria-label={t('savedSearch.remove', { name: savedSearch.name })}
                        className="rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 size={16} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
};

export default Profile;