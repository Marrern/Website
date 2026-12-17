import { useNavigate } from 'react-router-dom';
import { MapPin, Eye, ShieldCheck, Briefcase, Star } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import FavoriteButton from './FavoriteButton';
import ShareButton from './ShareButton';
import { getAttributeLabel } from '../utils/formatAttribute';
import { LISTING_FALLBACK_IMAGE } from '../utils/listingImage';

const ListingCard = ({ listing }) => {
  const navigate = useNavigate();
  const { t, categoryName, formatCurrency, formatNumber, formatTimeAgo } = useLanguage();
  const openListing = () => navigate(`/listings/${listing.id}`);
  const handleCardKeyDown = (event) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openListing();
    }
  };
  const fallbackImage = LISTING_FALLBACK_IMAGE;
  const image = listing.images && listing.images.length > 0 ? listing.images[0] : fallbackImage;
  const handleImageError = (event) => {
    event.currentTarget.onerror = null;
    event.currentTarget.src = fallbackImage;
  };
  const attributes = listing.attributes || {};
  const isJob = listing.category_slug === 'jobs' || listing.parent_category_slug === 'jobs';
  const isFeatured = listing.is_featured === true || listing.featured === true;
  const categoryForAttributes = listing.category_slug === 'cars' ? 'cars' : (listing.category_slug || listing.parent_category_slug);

  const listingHighlights = [
    getAttributeLabel(categoryForAttributes, 'brand', attributes.brand, t),
    getAttributeLabel(categoryForAttributes, 'color', attributes.color, t),
    getAttributeLabel(categoryForAttributes, 'size', attributes.size, t),
    attributes.bedrooms ? t(attributes.bedrooms === 1 ? 'listing.bedroom' : 'listing.bedrooms', { count: attributes.bedrooms }) : null,
    attributes.floor_area_m2 ? `${formatNumber(attributes.floor_area_m2)} m²` : null,
  ].filter(Boolean).slice(0, 2).join(' · ');

  const jobHighlights = isJob ? [
    attributes.salary_min && attributes.salary_max && `${formatCurrency(attributes.salary_min)} - ${formatCurrency(attributes.salary_max)} ${attributes.salary_currency || 'EUR'}/${attributes.salary_period || 'year'}`,
    getAttributeLabel(categoryForAttributes, 'workplace', attributes.workplace, t),
    getAttributeLabel(categoryForAttributes, 'experience_level', attributes.experience_level, t),
  ].filter(Boolean).slice(0, 2).join(' · ') : null;

  const priceFormatted = listing.price ? formatCurrency(listing.price) : t('listing.price_on_request');
  const originalPriceFormatted = listing.original_price && listing.original_price > listing.price
    ? formatCurrency(listing.original_price)
    : null;
  const timeAgo = formatTimeAgo(new Date(listing.created_at));
  const condition = t(`condition.${listing.condition || 'used'}`);

  return (
    <article
      className={`card group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${isFeatured ? 'border-amber-300 ring-1 ring-amber-200' : ''}`}
      role="link"
      tabIndex={0}
      aria-label={`View listing: ${listing.title}`}
      onClick={openListing}
      onKeyDown={handleCardKeyDown}
    >
      <div className="relative h-56 overflow-hidden bg-gray-100 sm:h-52">
        <img
          src={image}
          alt={listing.title}
          loading="lazy"
          decoding="async"
          onError={handleImageError}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <FavoriteButton listing={listing} />
        <ShareButton
          title={listing.title}
          text={` ${listing.title} on SUQ Malta`}
          url={`https://suq-demo.onrender.com/listings/${encodeURIComponent(listing.id)}`}
          className="absolute right-2 top-14 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-gray-700 shadow-sm [&>span]:sr-only"
        />
        {isFeatured && (
          <div className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-amber-400 px-2.5 py-1.5 text-xs font-bold text-amber-950 shadow-sm">
            <Star size={13} fill="currentColor" />
            Featured
          </div>
        )}
        {(listing.category_name || listing.parent_category_name) && (
          <div className={`absolute ${isFeatured ? 'left-2 top-11' : 'left-2 top-2'} max-w-[calc(100%-3.75rem)] truncate rounded-md bg-white/95 px-2 py-1 text-xs font-semibold text-gray-700 shadow-sm`}>
            {[
              listing.parent_category_slug && categoryName(listing.parent_category_slug, listing.parent_category_name),
              listing.category_slug && categoryName(listing.category_slug, listing.category_name),
            ].filter(Boolean).join(' / ')}
          </div>
        )}
        {listing.status === 'reserved' && (
          <div className="absolute bottom-2 left-2 rounded-md bg-amber-100 px-2.5 py-1.5 text-xs font-bold text-amber-900 shadow-sm">
            {t('listing.reserved')}
          </div>
        )}
        <div className="absolute bottom-2 right-2 rounded-md bg-black/65 px-2 py-1 text-xs font-medium text-white">
          {condition}
        </div>
      </div>

      <div className="p-3.5 sm:p-4">
        <h3 className="mb-2 line-clamp-2 min-h-[2.9rem] text-base font-bold leading-snug text-gray-950 transition-colors group-hover:text-maltablue sm:text-lg">
          {listing.title}
        </h3>

        <div className="mb-3 flex min-h-8 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <p className="text-2xl font-extrabold leading-none tracking-tight text-maltablue sm:text-xl">{priceFormatted}</p>
          {originalPriceFormatted && (
            <p className="text-sm font-medium text-gray-400 line-through">{originalPriceFormatted}</p>
          )}
        </div>

        <div className="mb-2 flex min-w-0 items-center gap-1.5 text-sm text-gray-600">
          <MapPin size={15} className="shrink-0 text-gray-500" />
          <span className="truncate">{listing.location || 'Malta'}</span>
          {listing.distance_km !== undefined && listing.distance_km !== null && (
            <span className="ml-auto shrink-0 text-xs font-medium text-teal-700">
              {t('listing.distance_away', { distance: formatNumber(Number(listing.distance_km)) })}
            </span>
          )}
        </div>

        {listingHighlights && !isJob && (
          <p className="mb-2 line-clamp-1 text-xs text-gray-600">{listingHighlights}</p>
        )}
        {jobHighlights && (
          <p className="mb-2 flex items-center gap-1 text-xs text-gray-600">
            <Briefcase size={12} className="shrink-0 text-gray-400" />
            <span className="line-clamp-1">{jobHighlights}</span>
          </p>
        )}
        {listing.vehicle_details && (
          <p className="mb-2 line-clamp-1 text-xs text-gray-600">
            {listing.vehicle_details.year} · {formatNumber(Number(listing.vehicle_details.mileage_km))} km · {t(`option.${listing.vehicle_details.fuel_type}`)}
          </p>
        )}

        <div className="mt-3 flex min-h-8 items-center justify-between gap-2 border-t border-gray-100 pt-2.5">
          <span className="truncate text-xs text-gray-500">{timeAgo}</span>
          <div className="flex shrink-0 items-center gap-3">
            {listing.seller_verified && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700" title="Verified seller">
                <ShieldCheck size={14} />
                <span>Verified</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-xs text-gray-500" title={t('listing.views')}>
              <Eye size={14} />
              {listing.views || 0}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
};

export default ListingCard;
