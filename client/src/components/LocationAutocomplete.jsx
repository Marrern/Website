import { useEffect, useId, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';

const PHOTON_URL = 'https://photon.komoot.io/api/';
const MALTA_CENTER = { lat: 35.9375, lon: 14.3754 };

const formatAddress = (properties) => {
  const streetAddress = [properties.housenumber, properties.street].filter(Boolean).join(' ');
  const locality = properties.city || properties.locality || properties.district;
  const parts = [
    properties.name,
    streetAddress || properties.street,
    locality,
    properties.postcode,
    properties.state,
    properties.country,
  ].filter(Boolean);
  const uniqueParts = parts.filter((part, index) => (
    parts.findIndex((candidate) => String(candidate).toLowerCase() === String(part).toLowerCase()) === index
  ));
  return uniqueParts.join(', ');
};

const LocationAutocomplete = ({ id, value, onChange, onSelect, placeholder }) => {
  const { t } = useLanguage();
  const listboxId = useId();
  const [suggestions, setSuggestions] = useState([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [shouldSearch, setShouldSearch] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const query = value.trim();
    if (!shouldSearch || query.length < 3) {
      setSuggestions([]);
      setActiveIndex(-1);
      setLoading(false);
      setSearched(false);
      setError('');
      return undefined;
    }

    setSuggestions([]);
    setActiveIndex(-1);
    setSearched(false);
    const controller = new AbortController();
    const timeoutId = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({
          q: query,
          limit: '6',
          lang: 'en',
          lat: String(MALTA_CENTER.lat),
          lon: String(MALTA_CENTER.lon),
        });
        const response = await fetch(`${PHOTON_URL}?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error(t('location.search_failed'));

        const data = await response.json();
        if (!Array.isArray(data.features)) throw new Error(t('location.search_failed'));
        const places = data.features
          .filter((feature) => feature.properties?.country?.toLowerCase() === 'malta')
          .map((feature, index) => ({
            id: `${feature.properties.osm_type || 'place'}-${feature.properties.osm_id || index}`,
            label: formatAddress(feature.properties),
            longitude: Number(feature.geometry?.coordinates?.[0]),
            latitude: Number(feature.geometry?.coordinates?.[1]),
          }))
          .filter((place) => place.label);
        setSuggestions(places);
        setActiveIndex(-1);
        setSearched(true);
      } catch {
        if (!controller.signal.aborted) {
          setSuggestions([]);
          setError(true);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 350);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [value, shouldSearch]);

  const selectSuggestion = (suggestion) => {
    onChange(suggestion.label);
    onSelect?.({
      label: suggestion.label,
      latitude: Number.isFinite(suggestion.latitude) ? suggestion.latitude : null,
      longitude: Number.isFinite(suggestion.longitude) ? suggestion.longitude : null,
    });
    setSuggestions([]);
    setActiveIndex(-1);
    setShouldSearch(false);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'ArrowDown' && suggestions.length > 0) {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp' && suggestions.length > 0) {
      event.preventDefault();
      setActiveIndex((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
    } else if (event.key === 'Enter' && suggestions.length > 0) {
      event.preventDefault();
      selectSuggestion(suggestions[activeIndex >= 0 ? activeIndex : 0]);
    } else if (event.key === 'Escape') {
      setSuggestions([]);
      setActiveIndex(-1);
      setShouldSearch(false);
    }
  };

  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={suggestions.length > 0}
        aria-controls={listboxId}
        aria-activedescendant={activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined}
        aria-describedby={`${id}-help`}
        className="input"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setShouldSearch(true);
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          setSuggestions([]);
          setActiveIndex(-1);
          setShouldSearch(false);
        }}
        autoComplete="off"
        placeholder={placeholder || t('location.placeholder')}
      />
      {loading && <p role="status" className="mt-1 text-xs text-gray-500">{t('location.searching')}</p>}
      {error && (
        <p role="status" className="mt-1 text-xs text-amber-700">
          {t('location.search_failed')} {t('location.manual_fallback')}
        </p>
      )}
      {shouldSearch && searched && suggestions.length === 0 && !error && (
        <p role="status" className="mt-1 text-xs text-gray-500">{t('location.no_results')}</p>
      )}
      {suggestions.length > 0 && (
        <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg">
          <ul
            id={listboxId}
            role="listbox"
            aria-label={t('location.suggestions')}
            className="max-h-60 overflow-auto py-1"
          >
            {suggestions.map((suggestion, index) => (
              <li key={suggestion.id} role="presentation">
                <button
                  id={`${listboxId}-option-${index}`}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  className={`w-full px-3 py-2 text-left text-sm ${
                    index === activeIndex ? 'bg-emerald-50 text-suqteal' : 'text-gray-700 hover:bg-gray-50'
                  }`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectSuggestion(suggestion)}
                >
                  {suggestion.label}
                </button>
              </li>
            ))}
          </ul>
          <div className="border-t border-gray-100 px-3 py-1 text-right text-xs text-gray-500">
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              © OpenStreetMap contributors
            </a>
          </div>
        </div>
      )}
    </div>
  );
};

export default LocationAutocomplete;
