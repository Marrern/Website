import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

const CategoryCard = ({ category, count, image }) => {
  const { t } = useLanguage();

  return (
    <Link
      to={`/category/${category.slug}`}
      className="group flex min-h-24 items-center gap-4 rounded-2xl border border-gray-200 bg-white p-3 transition-colors hover:border-emerald-200 hover:bg-emerald-50/40"
    >
      <img
        src={image || '/images/listings/listing-placeholder.svg'}
        alt=""
        loading="lazy"
        decoding="async"
        className="h-16 w-16 shrink-0 rounded-lg bg-gray-100 object-cover"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-gray-900">{category.name}</span>
        <span className="mt-1 block text-sm text-gray-500">
          {t(count === 1 ? 'categoryCard.one_listing' : 'categoryCard.listings', { count })}
        </span>
      </span>
      <ArrowUpRight size={18} className="shrink-0 text-gray-400 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-maltablue" aria-hidden="true" />
    </Link>
  );
};

export default CategoryCard;