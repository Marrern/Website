import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BadgeCheck, Ban, CalendarDays, Flag, MailCheck, MapPin, Star, X } from 'lucide-react';
import api from '../services/api';
import { useLanguage } from '../context/LanguageContext';
import UserReviews from '../components/UserReviews';
import { PageCardSkeleton } from '../components/LoadingSkeletons';
import { ErrorState } from '../components/AsyncState';
import { useAuth } from '../context/AuthContext';
import { toast } from 'react-hot-toast';

const PublicProfile = () => {
  const { id } = useParams();
  const { t, formatCurrency, formatDate } = useLanguage();
  const { user: currentUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockSubmitting, setBlockSubmitting] = useState(false);

  useEffect(() => {
    if (!currentUser?.id || currentUser.id === id) { setIsBlocked(false); return; }
    api.get(`/users/${encodeURIComponent(currentUser.id)}/blocked`)
      .then((response) => setIsBlocked((response.data.blockedUserIds || []).includes(id)))
      .catch(() => {});
  }, [currentUser?.id, id]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    Promise.all([
      api.get(`/users/${id}`),
      api.get(`/users/${id}/listings`),
    ])
      .then(([profileResponse, listingsResponse]) => {
        if (!active) return;
        setProfile(profileResponse.data);
        setListings(listingsResponse.data.listings || []);
      })
      .catch((error) => {
        if (!active) return;
        setLoadError(error.response?.status === 404
          ? t('profile.profile_not_found')
          : t('profile.public_load_failed'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [id, t]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl py-4"><PageCardSkeleton count={3} /></div>
    );
  }

  if (loadError || !profile?.user) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-gray-200 bg-white p-8 text-center">
        <h1 className="text-xl font-bold text-gray-900">{t('profile.member_profile')}</h1>
        <p className="mt-2 text-gray-600">{loadError || t('profile.public_load_failed')}</p>
        <Link to="/" className="mt-5 inline-block text-sm font-semibold text-maltablue hover:underline">
          {t('listing.back_home')}
        </Link>
      </div>
    );
  }

  const { user, reviews = [] } = profile;
  const isTrustedSeller = user.trusted_seller === true || user.trusted_seller === 1 || user.trusted_seller === '1';

  const toggleBlock = async () => {
    setBlockSubmitting(true);
    try {
      if (isBlocked) {
        await api.delete(`/users/${encodeURIComponent(id)}/block`);
        setIsBlocked(false);
        toast.success('User unblocked.');
      } else {
        await api.post(`/users/${encodeURIComponent(id)}/block`);
        setIsBlocked(true);
        toast.success('User blocked. They can no longer message you.');
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not update block settings.');
    } finally { setBlockSubmitting(false); }
  };

  const submitProfileReport = async (event) => {
    event.preventDefault();
    if (!reportReason) return;
    setReportSubmitting(true);
    try {
      await api.post(`/users/${encodeURIComponent(id)}/report`, { reason: reportReason, details: reportDetails });
      toast.success(t('report.profile_success'));
      setReportOpen(false);
      setReportReason('');
      setReportDetails('');
    } catch (error) {
      toast.error(error.response?.data?.message || t('report.submit_failed'));
    } finally {
      setReportSubmitting(false);
    }
  };
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="relative h-32 w-full overflow-hidden rounded-t-2xl bg-gradient-to-r from-amber-500 via-amber-600 to-yellow-600 flex items-center justify-center">
          {user.banner ? (
            <img
              src={user.banner}
              alt=""
              className="absolute inset-0 h-full w-full object-cover object-center"
            />
          ) : (
            <span className="text-4xl lg:text-6xl font-black text-white/90 drop-shadow-lg tracking-wider">SUQ</span>
          )}
        </div>
        <div className="relative z-20 -mt-12 flex h-24 px-6">
          {user.avatar ? (
            <img src={user.avatar} alt="" className="h-24 w-24 rounded-2xl border-4 border-white object-cover shadow-lg" />
          ) : (
            <div className="flex h-24 w-24 items-center justify-center rounded-2xl border-4 border-white bg-white text-3xl font-black text-maltablue shadow-lg">
              {user.name?.charAt(0)?.toUpperCase() || 'U'}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-4 px-6 pb-6 pt-2 sm:flex-row sm:items-end">
          <div className="flex-1 pb-1">
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-gray-900">{user.name}</h1>
              {user.email_verified && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-800" title="Email Verified">
                  <MailCheck size={15} /> Email Verified
                </span>
              )}
              {isTrustedSeller && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800"
                  title="Trusted Seller"
                >
                  <BadgeCheck size={15} />
                  Trusted Seller
                </span>
              )}
            </div>
            <p className="mt-1 text-gray-600">{user.bio || t('profile.marketplace_member')}</p>
            <div className="mt-3 flex flex-wrap gap-4 text-sm text-gray-500">
              {user.location && <span className="inline-flex items-center gap-1"><MapPin size={15} />{user.location}</span>}
              {user.created_at && (
                <span className="inline-flex items-center gap-1">
                  <CalendarDays size={15} />{t('profile.member_since', { date: formatDate(new Date(user.created_at), { year: 'numeric', month: 'long' }) })}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
          {currentUser?.id && currentUser.id !== user.id && (
            <>
              <button type="button" onClick={toggleBlock} disabled={blockSubmitting} className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-600 hover:border-red-200 hover:text-red-700 disabled:opacity-50">
                <Ban size={15} /> {blockSubmitting ? 'Please wait…' : isBlocked ? 'Unblock user' : 'Block user'}
              </button>
              <button type="button" onClick={() => setReportOpen(true)} className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-600 hover:border-red-200 hover:text-red-700">
                <Flag size={15} /> {t('report.profile_button')}
              </button>
            </>
          )}
          <div className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
            <Star size={16} className="fill-suqgold text-suqgold" />
            {user.rating === null ? ' ' : Number(user.rating).toFixed(1)}
            <span className="font-normal text-gray-600">
              ({t(user.review_count === 1 ? 'profile.review_count_one' : 'profile.review_count', { count: user.review_count || 0 })})
            </span>
          </div>
          </div>
        </div>
      </section>

      {reportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="profile-report-title">
          <form onSubmit={submitProfileReport} className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 id="profile-report-title" className="text-lg font-bold text-gray-900">{t('report.profile_title')}</h2>
              <button type="button" onClick={() => setReportOpen(false)} aria-label="Close" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"><X size={18} /></button>
            </div>
            <label className="block text-sm font-medium text-gray-700">{t('report.reason_label')}
              <select required value={reportReason} onChange={(event) => setReportReason(event.target.value)} className="input mt-1">
                <option value="">{t('report.select_reason')}</option>
                <option value="scam">{t('report.reason_scam')}</option>
                <option value="harassment">{t('report.reason_harassment')}</option>
                <option value="spam">{t('report.reason_spam')}</option>
                <option value="fake_profile">{t('report.reason_fake_profile')}</option>
                <option value="inappropriate">{t('report.reason_inappropriate')}</option>
                <option value="other">{t('report.reason_other')}</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-gray-700">{t('report.details_optional')}
              <textarea rows={4} maxLength={1000} value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} className="input mt-1" placeholder={t('report.profile_placeholder')} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReportOpen(false)} className="btn-secondary px-4 py-2">{t('report.cancel')}</button>
              <button type="submit" disabled={reportSubmitting || !reportReason} className="btn-primary px-4 py-2 disabled:opacity-50">{reportSubmitting ? t('report.submitting') : t('report.submit')}</button>
            </div>
          </form>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(300px,0.7fr)]">
        <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-gray-900">{t('profile.public_listings')}</h2>
          {listings.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-500">{t('profile.no_public_listings')}</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {listings.map((listing) => (
                <Link
                  key={listing.id}
                  to={`/listings/${listing.id}`}
                  className="overflow-hidden rounded-xl border border-gray-200 transition-colors hover:border-maltablue"
                >
                  <img
                    src={listing.images?.[0] || '/images/listings/listing-placeholder.svg'}
                    alt=""
                    className="h-36 w-full bg-gray-100 object-cover"
                  />
                  <div className="p-3">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="line-clamp-2 font-semibold text-gray-900">{listing.title}</h3>
                      {listing.status === 'sold' && (
                        <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800">
                          {t('profile.listing_sold')}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-sm font-bold text-maltablue">
                      {listing.price ? formatCurrency(listing.price) : t('listing.price_on_request')}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
        <UserReviews rating={user.rating} reviewCount={user.review_count} reviews={reviews} />
      </div>
    </div>
  );
};

export default PublicProfile;
