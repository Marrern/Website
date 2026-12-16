import { useNavigate } from 'react-router-dom';
import { MapPin, Eye, ShieldCheck, Briefcase, Home, User } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import FavoriteButton from './FavoriteButton';
import { getAttributeLabel } from '../utils/formatAttribute';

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
  const fallbackImage = '/images/listings/listing-placeholder.svg';
  const image = listing.images && listing.images.length > 0 ? listing.images[0] : fallbackImage;
  const handleImageError = (event) => {
    event.currentTarget.onerror = null;
    event.currentTarget.src = fallbackImage;
  };
  const attributes = listing.attributes || {};
  const isJob = listing.category_slug === 'jobs' || listing.parent_category_slug === 'jobs';
  const categoryForAttributes = listing.category_slug === 'cars' ? 'cars' : (listing.category_slug || listing.parent_category_slug);
  
  const listingHighlights = [
    getAttributeLabel(categoryForAttributes, 'brand', attributes.brand, t),
    getAttributeLabel(categoryForAttributes, 'color', attributes.color, t),
    getAttributeLabel(categoryForAttributes, 'size', attributes.size, t),
    attributes.bedrooms ? t(attributes.bedrooms === 1 ? 'listing.bedroom' : 'listing.bedrooms', { count: attributes.bedrooms }) : null,
    attributes.floor_area_m2 ? `${formatNumber(attributes.floor_area_m2)} m²` : null,
  ].filter(Boolean).slice(0, 2).join(' · ');
  
  // Job-specific highlights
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
      className="card group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
      role="link"
      tabIndex={0}
      aria-label={`View listing: ${listing.title}`}
      onClick={openListing}
      onKeyDown={handleCardKeyDown}
    >
      <div className="relative h-52 overflow-hidden">
        <img
          src={image}
          alt={listing.title}
          loading="lazy"
          decoding="async"
          onError={handleImageError}
          className="h-52 w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <FavoriteButton listing={listing} />
        {(listing.category_name || listing.parent_category_name) && (
          <div className="absolute left-2 top-2 max-w-[calc(100%-3rem)] truncate rounded bg-white/90 px-2 py-1 text-xs font-medium text-gray-700">
            {[
              listing.parent_category_slug && categoryName(listing.parent_category_slug, listing.parent_category_name),
              listing.category_slug && categoryName(listing.category_slug, listing.category_name),
            ].filter(Boolean).join(' / ')}
          </div>
        )}
        <div className="absolute bottom-2 right-2 rounded bg-black/60 px-2 py-1 text-xs font-medium text-white">
          {condition}
        </div>
      </div>
      <div className="p-4">
        <div className="flex items-center gap-2 mb-1">
          <MapPin size={14} className="text-gray-500" />
          <span className="text-sm text-gray-600">{listing.location}</span>
        </div>
        {listing.distance_km !== undefined && listing.distance_km !== null && (
          <p className="mb-1 text-xs font-medium text-teal-700">
            {t('listing.distance_away', { distance: formatNumber(Number(listing.distance_km)) })}
          </p>
        )}
        <h3 className="font-semibold text-gray-900 mb-1 group-hover:text-maltablue transition-colors line-clamp-2">{listing.title}</h3>
        <div className="mb-2 flex items-center gap-2">
          <p className="text-xl font-extrabold tracking-tight text-maltablue">{priceFormatted}</p>
          {originalPriceFormatted && (
            <p className="text-lg font-medium text-gray-400 line-through">{originalPriceFormatted}</p>
          )}
        </div>
        {listingHighlights && !isJob && (
          <p className="mb-2 text-xs text-gray-600">{listingHighlights}</p>
        )}
        {jobHighlights && (
          <p className="mb-2 text-xs text-gray-600 flex items-center gap-1">
            <Briefcase size={12} className="text-gray-400" />
            {jobHighlights}
          </p>
        )}
        {listing.vehicle_details && (
          <p className="mb-2 text-xs text-gray-600">
            {listing.vehicle_details.year} · {formatNumber(Number(listing.vehicle_details.mileage_km))} km · {t(`option.${listing.vehicle_details.fuel_type}`)}
          </p>
        )}
        <div className="flex justify-end">
          <div className="flex items-center gap-1 text-xs text-gray-500">
            <Eye size={14} aria-label={t('listing.views')} />
            <span>{listing.views}</span>
          </div>
        </div>
        <div className="flex items-center justify-between mt-2 pt-2 border-t border-gray-100">
          <span className="text-xs text-gray-500">{timeAgo}</span>
          <span
            className={listing.seller_verified
              ? "inline-flex items-center gap-1 text-xs font-medium text-emerald-700"
              : "inline-flex items-center gap-1 text-xs font-medium text-gray-500"}
            title={listing.seller_verified ? 'Trusted Seller' : 'Not a Trusted Seller'}
          >
            <ShieldCheck size={14} />
            {listing.seller_verified ? 'Trusted Seller' : 'Not a Trusted Seller'}
          </span>
        </div>
      </div>
    </article>
  );
};

export default ListingCard;