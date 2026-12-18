import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import translations from '../i18n/translations';

const LANGUAGE_STORAGE_KEY = 'suq-language';
const LEGACY_LANGUAGE_STORAGE_KEY = 'placeholder-language';
const LanguageContext = createContext(null);

const getInitialLanguage = () => {
  const savedLanguage = localStorage.getItem(LANGUAGE_STORAGE_KEY)
    || localStorage.getItem(LEGACY_LANGUAGE_STORAGE_KEY);
  return savedLanguage === 'mt' ? 'mt' : 'en';
};

export const LanguageProvider = ({ children }) => {
  const [language, setLanguage] = useState(getInitialLanguage);

  useEffect(() => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    document.documentElement.lang = language;
    document.title = translations[language]['document.title'];
    document.querySelector('meta[name="description"]')?.setAttribute(
      'content',
      translations[language]['document.description']
    );
  }, [language]);

  const value = useMemo(() => {
    const t = (key, variables = {}, fallback) => {
      const message = translations[language][key] || translations.en[key] || fallback || key;
      return Object.entries(variables).reduce(
        (text, [name, replacement]) => text.replaceAll(`{${name}}`, String(replacement)),
        message
      );
    };

    const normalizeCategoryKey = (value) => String(value || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\\u0300-\\u036f]/g, '')
      .replace(/[_\\s]+/g, '-');

    const categoryName = (slug, fallback = '') => {
      const categoryTranslations = translations[language];
      const normalizedSlug = normalizeCategoryKey(slug);
      const directTranslation = categoryTranslations[`category.${slug}`]
        || categoryTranslations[`category.${normalizedSlug}`];
      if (directTranslation) return directTranslation;

      // Some older category records may use their display name or a legacy slug.
      // Resolve those records to the same translation key instead of showing English.
      if (language === 'mt' && fallback) {
        const normalizedFallback = normalizeCategoryKey(fallback);
        const matchingSlug = Object.keys(categoryTranslations).find((key) => (
          key.startsWith('category.')
          && normalizeCategoryKey(key.slice('category.'.length)) === normalizedFallback
        ));
        if (matchingSlug) return categoryTranslations[matchingSlug];
      }

      return fallback;
    };

    const categoryDescription = (slug, fallback = '') => {
      const translated = translations[language][`categoryDescription.${slug}`];
      if (translated) return translated;
      return language === 'mt'
        ? t('categoryDescription.subcategory', { name: categoryName(slug, fallback) })
        : fallback;
    };

    const locale = language === 'mt' ? 'mt-MT' : 'en-MT';
    const formatCurrency = (amount) => `€${new Intl.NumberFormat(locale, {
      maximumFractionDigits: 2,
    }).format(amount)}`;
    const formatNumber = (amount) => new Intl.NumberFormat(locale).format(amount);
    const formatDate = (date, options) => new Intl.DateTimeFormat(locale, options).format(date);
    const formatTime = (date, options) => new Intl.DateTimeFormat(locale, options).format(date);
    const formatTimeAgo = (date) => {
      const elapsedSeconds = Math.round((date.getTime() - Date.now()) / 1000);
      const units = [
        ['year', 31536000],
        ['month', 2592000],
        ['week', 604800],
        ['day', 86400],
        ['hour', 3600],
        ['minute', 60],
      ];
      const relativeTime = new Intl.RelativeTimeFormat(language === 'mt' ? 'mt' : 'en', { numeric: 'auto' });
      const match = units.find(([, seconds]) => Math.abs(elapsedSeconds) >= seconds);
      return match
        ? relativeTime.format(Math.round(elapsedSeconds / match[1]), match[0])
        : relativeTime.format(elapsedSeconds, 'second');
    };

    return {
      language,
      setLanguage,
      t,
      categoryName,
      categoryDescription,
      formatCurrency,
      formatNumber,
      formatDate,
      formatTime,
      formatTimeAgo,
    };
  }, [language]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used within a LanguageProvider');
  return context;
};
