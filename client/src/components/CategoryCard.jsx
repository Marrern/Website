import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

const CategoryCard = ({ category, count, image }) => {
  const { t } = useLanguage();

  return (
    <Link
      to={`/category/${category.slug}`}
      className="group relative flex min-h-24 items-center gap-2 rounded-2xl border border-gray-200 bg-white p-2 transition-colors hover:border-emerald-200 hover:bg-emerald-50/40 sm:gap-4 sm:p-3"
    >
      <img
        src={image || '/images/listings/listing-placeholder.svg'}
        alt=""
        loading="lazy"
        decoding="async"
        className="h-10 w-10 shrink-0 rounded-lg bg-gray-100 object-cover sm:h-16 sm:w-16"
      />
      <span className="min-w-0 flex-1">
        <span className="block min-w-0 overflow-visible whitespace-normal break-words [overflow-wrap:anywhere] text-sm font-semibold leading-snug text-gray-900 sm:text-base">
          {category.name}
        </span>
        <span className="mt-1 block text-sm text-gray-500">
          {t(count === 1 ? 'categoryCard.one_listing' : 'categoryCard.listings', { count })}
        </span>
      </span>
      <ArrowUpRight
        size={16}
        className="hidden shrink-0 text-gray-400 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-maltablue sm:block sm:h-[18px] sm:w-[18px]"
        aria-hidden="true"
      />
    </Link>
  );
};

export default CategoryCard;