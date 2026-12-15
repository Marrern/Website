import { Link } from 'react-router-dom';
import { ArrowRight, Heart } from 'lucide-react';
import ListingCard from '../components/ListingCard';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

const Favorites = () => {
  const { favorites, favoritesLoading, favoritesError, loadFavorites } = useAuth();
  const { t } = useLanguage();

  return (
    <div className="space-y-8">
      <header className="rounded-3xl bg-gradient-to-br from-[#eef5f1] via-[#fbfaf6] to-[#f8f0db] px-6 py-8 sm:px-9">
        <p className="mb-2 inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-maltablue">
          <Heart size={16} className="fill-rose-500 text-rose-500" aria-hidden="true" />
          {t('favorites.eyebrow')}
        </p>
        <h1 className="text-3xl font-semibold text-suqteal">{t('favorites.title')}</h1>
        <p className="mt-2 max-w-xl text-gray-600">{t('favorites.subtitle')}</p>
      </header>

      {favoritesLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="card animate-pulse">
              <div className="h-52 bg-gray-200" />
              <div className="p-4">
                <div className="mb-2 h-4 w-3/4 rounded bg-gray-200" />
                <div className="h-4 w-1/2 rounded bg-gray-200" />
              </div>
            </div>
          ))}
        </div>
      ) : favoritesError ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          <p>{t('favorites.load_error')}</p>
          <button type="button" onClick={loadFavorites} className="mt-3 font-semibold underline">
            {t('favorites.retry')}
          </button>
        </div>
      ) : favorites.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-emerald-200 bg-[#f6faf7] px-6 py-12 text-center">
          <Heart size={32} className="mx-auto text-maltablue" aria-hidden="true" />
          <h2 className="mt-4 text-xl font-semibold text-suqteal">{t('favorites.empty_title')}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-gray-600">{t('favorites.empty_description')}</p>
          <Link to="/search" className="btn-primary mt-5 inline-flex items-center gap-2">
            {t('favorites.browse')} <ArrowRight size={16} />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {favorites.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
        </div>
      )}
    </div>
  );
};

export default Favorites;
