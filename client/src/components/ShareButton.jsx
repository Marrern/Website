import { Share2 } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useLanguage } from '../context/LanguageContext';

const ShareButton = ({ title, text, url, className = '' }) => {
  const { t } = useLanguage();

  const shareListing = async (event) => {
    event.preventDefault();
    event.stopPropagation();

    const shareUrl = url || window.location.href;
    const shareData = {
      title: title || 'SUQ Malta',
      text: text || title || 'Check out this listing on SUQ Malta',
      url: shareUrl,
    };

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share(shareData);
        return;
      }

      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        toast.success(t('listing.link_copied'));
        return;
      }

      const temporaryInput = document.createElement('textarea');
      temporaryInput.value = shareUrl;
      temporaryInput.setAttribute('readonly', '');
      temporaryInput.style.position = 'absolute';
      temporaryInput.style.left = '-9999px';
      document.body.appendChild(temporaryInput);
      temporaryInput.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(temporaryInput);
      if (!copied) throw new Error('Clipboard unavailable');
      toast.success(t('listing.link_copied'));
    } catch (error) {
      if (error?.name === 'AbortError') return;
      toast.error(t('listing.share_failed') || 'Unable to share this listing');
    }
  };

  return (
    <button
      type="button"
      onClick={shareListing}
      aria-label={t('listing.share')}
      title={t('listing.share')}
      className={className}
    >
      <Share2 size={18} />
      <span>{t('listing.share')}</span>
    </button>
  );
};

export default ShareButton;
