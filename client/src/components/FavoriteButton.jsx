import { useState } from 'react';
import { Heart } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

const FavoriteButton = ({ listing, className = '' }) => {
  const { user, favorites, favoritesLoading, toggleFavorite } = useAuth();
  const { t } = useLanguage();
  const [saving, setSaving] = useState(false);
  const isFavorite = favorites.some((favorite) => favorite.id === listing.id);

  const handleClick = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!user) {
      toast.error(t('favorites.sign_in_required'));
      return;
    }

    setSaving(true);
    try {
      const saved = await toggleFavorite(listing);
      toast.success(t(saved ? 'favorites.added' : 'favorites.removed'));
    } catch (error) {
      toast.error(error.response?.data?.message || t('favorites.action_failed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <button
      type="button"
      aria-label={t(isFavorite ? 'favorites.remove' : 'favorites.add')}
      aria-pressed={isFavorite}
      title={t(isFavorite ? 'favorites.remove' : 'favorites.add')}
      disabled={saving || (user && favoritesLoading)}
      onClick={handleClick}
      className={`absolute right-2 top-2 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-white/95 shadow-md transition hover:scale-105 hover:bg-white disabled:cursor-wait disabled:opacity-60 ${
        isFavorite ? 'text-rose-600' : 'text-gray-600'
      } ${className}`}
    >
      <Heart size={20} fill={isFavorite ? 'currentColor' : 'none'} strokeWidth={2.2} />
    </button>
  );
};

export default FavoriteButton;
