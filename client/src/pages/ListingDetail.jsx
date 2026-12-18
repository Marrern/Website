import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import { Mail, MapPin, MessageCircle, Eye, Calendar, CalendarDays, Clock3, BadgeCheck, Star, ArrowRight, ChevronLeft, ChevronRight, Phone, Flag, X, ZoomIn, ZoomOut } from 'lucide-react';
import LISTING_ATTRIBUTES from '../../../shared/listingAttributes.json';
import { useLanguage } from '../context/LanguageContext';
import { Helmet } from 'react-helmet-async';
import FavoriteButton from '../components/FavoriteButton';
import ShareButton from '../components/ShareButton';
import { PageCardSkeleton } from '../components/LoadingSkeletons';
import { ErrorState } from '../components/AsyncState';
import { getAttributeLabel, formatVehicleValue } from '../utils/formatAttribute';
import { LISTING_FALLBACK_IMAGE } from '../utils/listingImage';

const ListingDetail = () => {
  const { t, categoryName, formatCurrency, formatNumber, formatDate } = useLanguage();
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [listing, setListing] = useState(null);
  const [sellerProfile, setSellerProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [contactingSeller, setContactingSeller] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [reportReason, setReportReason] = useState('suspected_scam');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSaving, setReportSaving] = useState(false);
  const [isImageViewerOpen, setIsImageViewerOpen] = useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [imageZoom, setImageZoom] = useState(1);
  const pinchStartDistance = useRef(0);

  const getTouchDistance = (touches) => {
    if (!touches || touches.length < 2) return 0;
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  // Each listing detail navigation should start at the top, not retain the previous page's scroll position.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [id]);

  useEffect(() => {
    api.get(`/listings/${id}`)
      .then(res => {
        setListing(res.data.listing);
        setLoading(false);
      })
      .catch(() => {
        toast.error(t('listing.load_failed'));
        setLoading(false);
      });
  }, [id]);

  useEffect(() => {
    if (!listing?.seller_id) return undefined;
    let active = true;
    api.get(`/users/${encodeURIComponent(listing.seller_id)}`)
      .then((response) => {
        if (active) setSellerProfile(response.data || null);
      })
      .catch(() => {
        if (active) setSellerProfile(null);
      });
    return () => { active = false; };
  }, [listing?.seller_id]);

  // Keep a small, private on-device history so visitors can return to listings they opened.
  useEffect(() => {
    if (!listing?.id || listing.status !== 'active') return;
    try {
      const storageKey = 'suq_recently_viewed:' + (user?.id || 'guest');
      const previous = JSON.parse(localStorage.getItem(storageKey) || '[]');
      const next = [listing, ...previous.filter((item) => String(item?.id) !== String(listing.id) && item?.status === 'active')].slice(0, 8);
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch (error) {
      console.warn('Could not save recently viewed listing', error);
    }
  }, [listing, user?.id]);

  useEffect(() => {
    if (!isImageViewerOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    const imageCount = listing?.images?.length || 1;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setIsImageViewerOpen(false);
      if (event.key === 'ArrowLeft' && imageCount > 1) {
        setActiveImageIndex((current) => (current - 1 + imageCount) % imageCount);
      }
      if (event.key === 'ArrowRight' && imageCount > 1) {
        setActiveImageIndex((current) => (current + 1) % imageCount);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isImageViewerOpen, listing?.images?.length]);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl py-4"><PageCardSkeleton count={3} /></div>
    );
  }

  if (!listing) {
    return (
      <div className="mx-auto max-w-2xl py-10 text-center">
        <ErrorState title={t('listing.not_found')} description={t('listing.not_found_description')} onRetry={() => window.location.reload()} />
        <Link to="/" className="mt-4 inline-block btn-secondary">{t('listing.go_home')}</Link>
      </div>
    );
  }

  const isOwner = user && listing.seller_id === user.id;
  const fallbackImage = LISTING_FALLBACK_IMAGE;
  const galleryImages = listing.images && listing.images.length > 0 ? listing.images : [fallbackImage];
  const mainImage = galleryImages[Math.min(activeImageIndex, galleryImages.length - 1)] || fallbackImage;
  const openImageViewer = (index = activeImageIndex) => {
    setActiveImageIndex(index);
    setImageZoom(1);
    setIsImageViewerOpen(true);
  };
  const showPreviousImage = () => setActiveImageIndex((current) => (current - 1 + galleryImages.length) % galleryImages.length);
  const showNextImage = () => setActiveImageIndex((current) => (current + 1) % galleryImages.length);

  const handleImageError = (event) => {
    event.currentTarget.onerror = null;
    event.currentTarget.src = fallbackImage;
  };
  const vehicleDetails = listing.vehicle_details;
  const listingAttributeFields = LISTING_ATTRIBUTES[listing.category_slug]
    || LISTING_ATTRIBUTES[listing.parent_category_slug]
    || [];
  const listingAttributeSpecs = listingAttributeFields.flatMap((field) => {
    const value = listing.attributes?.[field.name];
    if (value === undefined || value === null || value === '') return [];
    return [[t(`attribute.${field.name}`), getAttributeLabel(listing.category_slug || listing.parent_category_slug, field.name, value, t)]];
  });
  const vehicleSpecs = vehicleDetails ? [
    [t('vehicle.make'), vehicleDetails.make],
    [t('vehicle.model'), vehicleDetails.model],
    [t('vehicle.year'), vehicleDetails.year],
    [t('detail.mileage'), vehicleDetails.mileage_km != null ? `${formatNumber(Number(vehicleDetails.mileage_km))} km` : null],
    [t('detail.fuel'), formatVehicleValue(vehicleDetails.fuel_type, t)],
    [t('detail.transmission'), formatVehicleValue(vehicleDetails.transmission, t)],
    [t('detail.body_type'), formatVehicleValue(vehicleDetails.body_type, t)],
    [t('detail.version'), vehicleDetails.trim],
    [t('detail.engine_size'), vehicleDetails.engine_cc ? `${formatNumber(Number(vehicleDetails.engine_cc))} cc` : null],
    [t('detail.power'), vehicleDetails.power_hp ? `${vehicleDetails.power_hp} hp` : null],
    [t('detail.drivetrain'), formatVehicleValue(vehicleDetails.drivetrain, t)],
    [t('detail.colour'), vehicleDetails.color],
    [t('detail.doors'), vehicleDetails.doors],
    [t('detail.seats'), vehicleDetails.seats],
    [t('detail.previous_owners'), vehicleDetails.owners],
    [t('detail.first_registration'), vehicleDetails.registration_year],
    [t('detail.vrt'), vehicleDetails.vrt_valid_until],
    [t('detail.service_history'), formatVehicleValue(vehicleDetails.service_history, t)],
  ].filter(([, value]) => value !== undefined && value !== null && value !== '') : [];
  const contactSeller = async () => {
    setContactingSeller(true);
    try {
      const response = await api.post('/messages/conversations', { listing_id: listing.id });
      navigate('/messages', { state: { conversation: response.data.conversation } });
    } catch (error) {
      toast.error(error.response?.data?.message || t('listing.contact_failed'));
    } finally {
      setContactingSeller(false);
    }
  };

  const submitReport = async (event) => {
    event.preventDefault();
    setReportSaving(true);
    try {
      await api.post(`/listings/${encodeURIComponent(listing.id)}/report`, {
        reason: reportReason,
        details: reportDetails,
      });
      setReportSubmitted(true);
      setReporting(false);
      toast.success(t('report.submitted'));
    } catch (error) {
      toast.error(error.response?.data?.code === 'REPORT_ALREADY_EXISTS'
        ? t('report.already_reported')
        : error.response?.data?.message || t('report.submit_failed'));
    } finally {
      setReportSaving(false);
    }
  };

  const seller = sellerProfile?.user || {};
  const sellerRating = seller.rating;
  const sellerReviewCount = Number(seller.review_count || 0);
  const isSellerVerified = listing.seller_verified === true || Number(listing.seller_verified) === 1;
  const formatAverageResponseTime = (seconds) => {
    if (seconds === null || seconds === undefined || !Number.isFinite(Number(seconds))) {
      return t('listing.not_enough_data');
    }
    const totalMinutes = Math.max(1, Math.round(Number(seconds) / 60));
    if (totalMinutes < 60) return `${totalMinutes} min`;
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours < 24) return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
    const days = Math.floor(hours / 24);
    const remainingHours = hours % 24;
    return remainingHours ? `${days}d ${remainingHours}h` : `${days}d`;
  };

  const isPublicListing = listing.status === 'active';
  const listingTitle = `${listing.title} in ${listing.location || 'Malta'} | SUQ Malta`;
  const listingDescription = (listing.description || `View ${listing.title} for sale on SUQ Malta.`).replace(/\s+/g, ' ').slice(0, 155);
  const canonicalUrl = `https://suq-demo.onrender.com/listings/${encodeURIComponent(listing.id)}`;
  const listingSchema = {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": listing.title,
    "description": listingDescription,
    "image": listing.images?.length ? listing.images : undefined,
    "sku": String(listing.id),
    "category": listing.category_name || listing.category_slug,
    "offers": {
      "@type": "Offer",
      "url": canonicalUrl,
      "priceCurrency": "EUR",
      "availability": isPublicListing ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      ...(listing.price !== null && listing.price !== undefined ? { "price": Number(listing.price).toFixed(2) } : {})
    }
  };

  return (
    <>
      <Helmet>
        <title>{listingTitle}</title>
        <meta name="description" content={listingDescription} />
        <meta name="robots" content={isPublicListing ? 'index,follow,max-image-preview:large' : 'noindex,follow'} />
        <link rel="canonical" href={canonicalUrl} />
        <meta property="og:type" content="product" />
        <meta property="og:locale" content="en_MT" />
        <meta property="og:title" content={listingTitle} />
        <meta property="og:description" content={listingDescription} />
        <meta property="og:url" content={canonicalUrl} />
        {listing.images?.[0] && <meta property="og:image" content={listing.images[0]} />}
        {isPublicListing && <script type="application/ld+json">{JSON.stringify(listingSchema)}</script>}
      </Helmet>
      <div className="space-y-8">
      <Link to="/" className="inline-flex items-center gap-2 text-sm text-maltablue hover:underline mb-4">
        <ChevronLeft size={16} /> {t('listing.back_home')}
      </Link>

      <div className="relative">
        <button
          type="button"
          onClick={() => openImageViewer(activeImageIndex)}
          className="flex h-[400px] w-full items-center justify-center overflow-hidden rounded-xl bg-gray-100 p-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-suqteal"
          aria-label="Open listing photo in full view"
        >
          <img
            src={mainImage}
            alt={listing.title}
            fetchPriority="high"
            decoding="async"
            onError={handleImageError}
            className="h-full w-full object-contain"
          />
        </button>
        <div className="absolute right-3 top-3 z-20 flex items-center gap-2">
          <ShareButton
            title={listing.title}
            text={`${listing.title} on SUQ Malta`}
            url={canonicalUrl}
            className="relative inline-flex h-10 items-center justify-center gap-2 rounded-full bg-white/95 px-4 text-sm font-semibold text-gray-800 shadow-md transition hover:bg-white"
          />
          <FavoriteButton listing={listing} className="relative right-auto top-auto z-auto h-10 w-10 shrink-0" />
        </div>
        {listing.images && listing.images.length > 1 && (
          <div className="absolute bottom-4 left-4 flex gap-2">
            {listing.images.slice(0, 4).map((img, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setActiveImageIndex(i)}
                onDoubleClick={() => openImageViewer(i)}
                aria-label={`Show listing photo ${i + 1}`}
                className={`h-12 w-12 overflow-hidden rounded border-2 bg-white shadow-sm ${activeImageIndex === i ? 'border-suqteal' : 'border-white'}`}
              >
                <img
                  src={img}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  onError={handleImageError}
                  className="h-full w-full object-contain"
                />
              </button>
            ))}
          </div>
        )}
      </div>
      {isImageViewerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Listing photo viewer"
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/95 p-3 sm:p-6"
          onClick={(event) => { if (event.target === event.currentTarget) setIsImageViewerOpen(false); }}
        >
          <div className="absolute right-3 top-3 z-10 flex items-center gap-2 sm:right-6 sm:top-6">
            <button type="button" onClick={() => setImageZoom((zoom) => Math.max(1, zoom - 0.5))} className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="Zoom out"><ZoomOut size={21} /></button>
            <button type="button" onClick={() => setImageZoom((zoom) => Math.min(4, zoom + 0.5))} className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="Zoom in"><ZoomIn size={21} /></button>
            <button type="button" onClick={() => setIsImageViewerOpen(false)} className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-gray-900 shadow-lg hover:bg-gray-100" aria-label="Close image viewer"><X size={23} /></button>
          </div>
          {galleryImages.length > 1 && (
            <button type="button" onClick={showPreviousImage} className="absolute left-2 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 sm:left-6" aria-label="Previous photo"><ChevronLeft size={28} /></button>
          )}
          <div
            className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden"
            onTouchStart={(event) => { pinchStartDistance.current = getTouchDistance(event.touches); }}
            onTouchMove={(event) => {
              const distance = getTouchDistance(event.touches);
              if (distance && pinchStartDistance.current) {
                const ratio = distance / pinchStartDistance.current;
                setImageZoom((zoom) => Math.max(1, Math.min(4, zoom * ratio)));
                pinchStartDistance.current = distance;
              }
            }}
            onTouchEnd={() => { pinchStartDistance.current = 0; }}
            onDoubleClick={() => setImageZoom((zoom) => zoom > 1 ? 1 : 2)}
          >
            <img
              src={galleryImages[activeImageIndex] || fallbackImage}
              alt={`${listing.title} photo ${activeImageIndex + 1}`}
              onError={handleImageError}
              draggable="false"
              className="max-h-full max-w-full select-none object-contain transition-transform duration-150"
              style={{ transform: `scale(${imageZoom})`, touchAction: 'none' }}
            />
          </div>
          {galleryImages.length > 1 && (
            <>
              <button type="button" onClick={showNextImage} className="absolute right-2 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 sm:right-6" aria-label="Next photo"><ChevronRight size={28} /></button>
              <div className="pb-2 pt-3 text-sm font-medium text-white/80">{activeImageIndex + 1} / {galleryImages.length}</div>
            </>
          )}
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <h1 className="text-2xl font-bold text-gray-900">{listing.title}</h1>
          {listing.status === 'sold' && (
            <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-800">
              {t('listing.sold')}
            </span>
          )}
          {listing.status === 'reserved' && (
            <span className="inline-flex rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900">
              {t('listing.reserved')}
            </span>
          )}
          <div className="flex items-center gap-4 mb-2">
            <div className="flex flex-col items-start">
              <span className="text-3xl font-bold text-maltablue">
                {listing.price ? formatCurrency(listing.price) : t('listing.price_on_request')}
              </span>
              {listing.original_price && listing.original_price > listing.price && (
                <span className="text-lg font-medium text-gray-400 line-through">
                  {formatCurrency(listing.original_price)}
                </span>
              )}
            </div>
            {listing.condition && (
              <span className="px-2 py-1 rounded bg-gray-100 text-gray-600 text-xs font-medium uppercase">
                {listing.condition}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 text-gray-600 text-sm mb-1">
            <MapPin size={16} />
            <span>{listing.location}</span>
          </div>
          <div className="flex items-center gap-3 text-gray-600 text-sm mb-4">
            <Calendar size={16} />
            <span>{formatDate(new Date(listing.created_at))}</span>
          </div>
          {vehicleSpecs.length > 0 && (
            <section aria-labelledby="vehicle-specs-heading" className="rounded-xl border border-gray-200 bg-gray-50 p-5">
              <h2 id="vehicle-specs-heading" className="mb-4 text-lg font-semibold text-gray-900">{t('listing.vehicle_specs')}</h2>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {vehicleSpecs.map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-gray-100 bg-white p-3">
                    <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</dt>
                    <dd className="mt-1 font-semibold text-gray-900">{formatVehicleValue(value)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {listingAttributeSpecs.length > 0 && (
            <section aria-labelledby="listing-attributes-heading" className="rounded-xl border border-gray-200 bg-gray-50 p-5">
              <h2 id="listing-attributes-heading" className="mb-4 text-lg font-semibold text-gray-900">{t('listing.more_details')}</h2>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {listingAttributeSpecs.map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-gray-100 bg-white p-3">
                    <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</dt>
                    <dd className="mt-1 font-semibold text-gray-900">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          <div className="bg-gray-50 rounded-xl p-6">
            <h3 className="font-semibold text-gray-900 mb-3">{t('listing.description')}</h3>
            <p className="text-gray-700 leading-relaxed whitespace-pre-line">{listing.description || t('listing.no_description')}</p>
          </div>
        </div>
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm sticky top-6">
            <div className="mb-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">{t('listing.price_label')}</p>
              <div className="flex flex-col items-start">
                <p className="text-3xl font-bold text-gray-900">
                  {listing.price ? formatCurrency(listing.price) : t('listing.contact')}
                </p>
                {listing.original_price && listing.original_price > listing.price && (
                  <p className="text-lg font-medium text-gray-400 line-through">
                    {formatCurrency(listing.original_price)}
                  </p>
                )}
              </div>
            </div>
            <section className="mb-5 overflow-hidden rounded-2xl border border-gray-200 bg-white p-4 shadow-sm" aria-label={t('listing.seller_info')}>
              <div className="flex items-center gap-3">
                <img
                  src={seller.avatar || listing.seller_avatar || 'https://api.dicebear.com/7.x/avataaars/svg?seed=' + listing.seller_name}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="h-14 w-14 shrink-0 rounded-full object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/users/${listing.seller_id}`} className="font-semibold text-gray-900 hover:text-maltablue hover:underline">
                      {seller.name || listing.seller_name}
                    </Link>
                    {isSellerVerified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800">
                        <BadgeCheck size={14} /> {t('listing.verified_seller')}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-gray-600">
                    <span className="inline-flex items-center gap-1">
                      <Star size={15} className={sellerRating != null ? 'fill-suqgold text-suqgold' : 'text-gray-300'} />
                      {sellerRating != null ? Number(sellerRating).toFixed(1) : t('listing.no_reviews_yet')}
                    </span>
                    {sellerRating != null && (
                      <span className="text-gray-500">
                        ({sellerReviewCount === 1 ? t('listing.review_count_one') : t('listing.review_count_other', { count: sellerReviewCount })})
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-3 divide-x divide-gray-100 border-y border-gray-100 py-3">
                <div className="px-1 text-center">
                  <CalendarDays size={17} className="mx-auto text-suqteal" />
                  <p className="mt-1 text-[11px] leading-tight text-gray-500">{t('listing.member_since')}</p>
                  <p className="mt-1 text-xs font-semibold text-gray-900">
                    {seller.created_at ? formatDate(new Date(seller.created_at), { year: 'numeric', month: 'short' }) : '—'}
                  </p>
                </div>
                <div className="px-1 text-center">
                  <Clock3 size={17} className="mx-auto text-suqteal" />
                  <p className="mt-1 text-[11px] leading-tight text-gray-500">{t('listing.average_response_time')}</p>
                  <p className="mt-1 text-xs font-semibold text-gray-900">
                    {formatAverageResponseTime(seller.average_response_seconds)}
                  </p>
                </div>
                <div className="px-1 text-center">
                  <BadgeCheck size={17} className="mx-auto text-suqteal" />
                  <p className="mt-1 text-[11px] leading-tight text-gray-500">{t('listing.completed_sales')}</p>
                  <p className="mt-1 text-xs font-semibold text-gray-900">
                    {formatNumber(Number(seller.completed_sales || 0))}
                  </p>
                </div>
              </div>
              <Link to={`/users/${listing.seller_id}`} className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-emerald-50 px-3 py-3 text-sm font-semibold text-suqteal transition-colors hover:bg-emerald-100">
                {t('listing.view_seller_profile')} <ArrowRight size={17} />
              </Link>
              {(listing.seller_phone || listing.seller_email) && (
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs">
                  {listing.seller_phone && <a href={`tel:${listing.seller_phone}`} className="inline-flex items-center gap-1 text-maltablue hover:underline"><Phone size={13} /> {listing.seller_phone}</a>}
                  {listing.seller_email && <a href={`mailto:${listing.seller_email}`} className="inline-flex items-center gap-1 text-maltablue hover:underline"><Mail size={13} /> {listing.seller_email}</a>}
                </div>
              )}
            </section>
            {!user ? (
              <div className="space-y-3">
                <p className="text-sm text-gray-600 mb-2">{t('listing.login_to_contact')}</p>
                <Link to="/login" className="btn-primary w-full py-3 flex items-center justify-center">
                  {t('listing.login')}
                </Link>
              </div>
            ) : isOwner && listing.status === 'sold' ? (
              <p className="rounded-lg bg-emerald-50 px-4 py-3 text-center font-semibold text-emerald-800">
                {t('listing.sold')}
              </p>
            ) : isOwner ? (
              <div className="space-y-3">
                <Link to={`/edit-listing/${id}`} className="btn-outline w-full py-3 flex items-center justify-center">
                  {t('listing.edit')}
                </Link>
                <button
                  onClick={() => {
                    if (window.confirm(t('listing.confirm_delete'))) {
                      api.delete(`/listings/${id}`)
                        .then(() => {
                          toast.success(t('listing.deleted'));
                          navigate('/my-listings');
                        })
                        .catch(() => toast.error(t('listing.delete_failed')));
                    }
                  }}
                  className="w-full py-3 bg-red-50 text-red-600 border border-red-100 rounded-lg font-medium hover:bg-red-100 transition-colors"
                >
                  {t('listing.delete')}
                </button>
              </div>
            ) : listing.status === 'sold' ? (
              <p className="rounded-lg bg-emerald-50 px-4 py-3 text-center font-semibold text-emerald-800">
                {t('listing.sold')}
              </p>
            ) : (
              <div className="space-y-3">
                <button
                  onClick={contactSeller}
                  disabled={contactingSeller}
                  className="btn-primary w-full py-3 flex items-center justify-center gap-2"
                >
                  <MessageCircle size={20} /> {contactingSeller ? t('listing.opening_chat') : t('listing.contact')}
                </button>
                <ShareButton
                  title={listing.title}
                  text={`${listing.title} on SUQ Malta`}
                  url={canonicalUrl}
                  className="btn-secondary w-full py-3 flex items-center justify-center gap-2"
                />
              </div>
            )}
            {listing.status === 'active' && !isOwner && (
              <div className="mt-4 border-t border-gray-100 pt-4">
                {reportSubmitted ? (
                  <p role="status" className="text-sm text-emerald-700">{t('report.submitted')}</p>
                ) : reporting && user ? (
                  <form onSubmit={submitReport} className="space-y-3">
                    <label htmlFor="listing-report-reason" className="block text-sm font-medium text-gray-700">
                      {t('report.reason')}
                    </label>
                    <select
                      id="listing-report-reason"
                      className="input"
                      value={reportReason}
                      onChange={(event) => setReportReason(event.target.value)}
                    >
                      <option value="suspected_scam">{t('report.suspected_scam')}</option>
                      <option value="prohibited_item">{t('report.prohibited_item')}</option>
                      <option value="misleading">{t('report.misleading')}</option>
                      <option value="duplicate">{t('report.duplicate')}</option>
                      <option value="other">{t('report.other')}</option>
                    </select>
                    <label htmlFor="listing-report-details" className="block text-sm font-medium text-gray-700">
                      {t('report.details')}
                    </label>
                    <textarea
                      id="listing-report-details"
                      rows={3}
                      maxLength={1000}
                      className="input"
                      value={reportDetails}
                      onChange={(event) => setReportDetails(event.target.value)}
                      placeholder={t('report.details_placeholder')}
                    />
                    <button type="submit" disabled={reportSaving} className="btn-primary w-full py-2">
                      {reportSaving ? t('report.submitting') : t('report.submit')}
                    </button>
                    <button type="button" onClick={() => setReporting(false)} className="w-full py-1 text-sm text-gray-500 hover:text-gray-800">
                      {t('report.cancel')}
                    </button>
                  </form>
                ) : !user ? (
                  <Link to="/login" className="inline-flex items-center gap-2 text-sm font-medium text-red-700 hover:underline">
                    <Flag size={16} /> {t('report.login_to_report')}
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => setReporting(true)}
                    className="inline-flex items-center gap-2 text-sm font-medium text-red-700 hover:underline"
                  >
                    <Flag size={16} /> {t('report.button')}
                  </button>
                )}
              </div>
            )}
            <div className="pt-6 border-t border-gray-100">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t('listing.details')}</p>
              <div className="space-y-2 text-sm">
                <div className="flex items-start justify-between gap-4 text-gray-600">
                  <span className="shrink-0 whitespace-nowrap">{t('listing.category')}</span>
                  {listing.category_slug ? (
                    <Link to={`/category/${listing.category_slug}`} className="min-w-0 text-right font-medium text-maltablue hover:underline">
                      {[
                        listing.parent_category_slug && categoryName(listing.parent_category_slug, listing.parent_category_name),
                        listing.category_slug && categoryName(listing.category_slug, listing.category_name),
                      ].filter(Boolean).join(' / ')}
                    </Link>
                  ) : (
                    <span className="font-medium">{t('listing.general')}</span>
                  )}
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>{t('listing.condition')}</span>
                  <span className="font-medium">{t(`condition.${listing.condition || 'used'}`)}</span>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>{t('listing.views')}</span>
                  <span className="font-medium">{listing.views}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      </div>
    </>
  );
};

export default ListingDetail;