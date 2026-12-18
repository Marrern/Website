import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

const UserReviews = ({ rating, reviewCount, reviews = [] }) => {
  const { t, formatDate } = useLanguage();

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="mb-4 text-lg font-bold text-gray-900">{t('profile.rating_summary')}</h2>
      <div className="flex items-center gap-3">
        <span className="text-3xl font-black text-gray-900">
          {rating === null || rating === undefined ? 'N/A' : Number(rating).toFixed(1)}
        </span>
        <div>
          <div className="flex" aria-label={rating ? t('profile.rating_out_of', { rating }) : t('profile.no_reviews')}>
            {[1, 2, 3, 4, 5].map((value) => (
              <Star
                key={value}
                size={16}
                className={value <= Math.round(Number(rating || 0)) ? 'fill-suqgold text-suqgold' : 'text-gray-300'}
                aria-hidden="true"
              />
            ))}
          </div>
          <p className="mt-1 text-sm text-gray-600">
            {t(reviewCount === 1 ? 'profile.review_count_one' : 'profile.review_count', { count: reviewCount || 0 })}
          </p>
        </div>
      </div>

      {reviews.length === 0 ? (
        <p className="mt-4 text-sm text-gray-500">{t('profile.no_reviews')}</p>
      ) : (
        <div className="mt-5 divide-y divide-gray-100">
          {reviews.map((review) => (
            <article key={review.id} className="py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link to={`/users/${review.reviewer_id}`} className="font-semibold text-gray-900 hover:text-maltablue hover:underline">
                  {t('profile.review_by', { name: review.reviewer_name })}
                </Link>
                <time dateTime={review.created_at} className="text-xs text-gray-500">
                  {formatDate(new Date(review.created_at))}
                </time>
              </div>
              <div className="mt-1 flex" aria-label={t('profile.rating_out_of', { rating: review.rating })}>
                {[1, 2, 3, 4, 5].map((value) => (
                  <Star
                    key={value}
                    size={14}
                    className={value <= review.rating ? 'fill-suqgold text-suqgold' : 'text-gray-300'}
                    aria-hidden="true"
                  />
                ))}
              </div>
              <p className="mt-2 text-sm text-gray-700">
                {review.comment || t('profile.no_review_comment')}
              </p>
              {review.listing_id && (
                <Link to={`/listings/${review.listing_id}`} className="mt-2 inline-block text-xs text-maltablue hover:underline">
                  {t('profile.review_for_listing', { listing: review.listing_title })}
                </Link>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
};

export default UserReviews;
