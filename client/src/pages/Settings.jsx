import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Bell, ChevronRight, HelpCircle, Globe2, MapPin, Search, ShieldCheck, SlidersHorizontal, UserRound, Info } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

const STORAGE_KEY = 'suq-settings-v1';

const DEFAULTS = {
  notifications: {
    messages: true,
    listingUpdates: true,
    savedSearches: true,
    promotions: false,
  },
  defaultLocation: '',
  searchRadius: '25',
  sortOrder: 'newest',
};

const readSettings = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      ...DEFAULTS,
      ...saved,
      notifications: { ...DEFAULTS.notifications, ...(saved.notifications || {}) },
    };
  } catch {
    return DEFAULTS;
  }
};

const SettingsRow = ({ icon: Icon, title, description, to, trailing }) => {
  const content = (
    <>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-gray-600"><Icon size={19} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-gray-900">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-gray-500">{description}</span>
      </span>
      {trailing || <ChevronRight size={18} className="shrink-0 text-gray-400" />}
    </>
  );
  return to ? <Link to={to} className="flex min-h-[68px] items-center gap-3 rounded-xl px-3 py-3 transition hover:bg-gray-50">{content}</Link> : <div className="flex min-h-[68px] items-center gap-3 rounded-xl px-3 py-3">{content}</div>;
};

const Section = ({ title, children }) => (
  <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
    <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-gray-400">{title}</h2>
    <div className="divide-y divide-gray-100">{children}</div>
  </section>
);

const Settings = () => {
  const { language, setLanguage } = useLanguage();
  const [settings, setSettings] = useState(readSettings);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  const update = (key, value) => setSettings((current) => ({ ...current, [key]: value }));
  const updateNotification = (key, value) => setSettings((current) => ({
    ...current,
    notifications: { ...current.notifications, [key]: value },
  }));

  const toggle = (key, label) => (
    <label className="flex min-h-[58px] cursor-pointer items-center justify-between gap-4 py-3">
      <span className="min-w-0">
        <span className="block text-sm font-medium text-gray-800">{label}</span>
      </span>
      <input
        type="checkbox"
        checked={Boolean(settings.notifications[key])}
        onChange={(event) => updateNotification(key, event.target.checked)}
        className="h-5 w-5 shrink-0 cursor-pointer rounded border-gray-300 text-suqteal accent-emerald-700 focus:ring-suqteal"
      />
    </label>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-8">
      <div className="flex items-center gap-3">
        <Link to="/profile" aria-label="Back to profile" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 hover:bg-gray-50">
          <ArrowLeft size={19} />
        </Link>
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-suqteal">Your account</p>
          <h1 className="mt-0.5 text-2xl font-bold text-gray-900">Settings</h1>
        </div>
      </div>

      <div className="rounded-2xl bg-gradient-to-r from-emerald-900 to-emerald-700 p-5 text-white sm:p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15"><SlidersHorizontal size={21} /></span>
          <div>
            <h2 className="text-lg font-bold text-white">Make SUQ yours</h2>
            <p className="mt-0.5 text-sm text-emerald-100">Manage your account and marketplace preferences.</p>
          </div>
        </div>
      </div>

      <Section title="Account">
        <SettingsRow icon={UserRound} title="Personal information" description="Update your name, contact details and profile" to="/profile" />
        <SettingsRow icon={ShieldCheck} title="Password & security" description="Use the secure password reset process" to="/forgot-password" />
      </Section>

      <Section title="Notifications">
        <div className="flex items-center gap-2 px-3 pb-2 text-xs text-gray-500">
          <Bell size={14} /> Notification choices are saved on this device in Phase 1.
        </div>
        <div className="px-3">
          {toggle('messages', 'New messages')}
          {toggle('listingUpdates', 'Listing enquiries and updates')}
          {toggle('savedSearches', 'Saved search matches')}
          {toggle('promotions', 'SUQ news and promotions')}
        </div>
      </Section>

      <Section title="Preferences">
        <div className="flex items-center gap-3 px-3 py-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-gray-600"><Globe2 size={19} /></span>
          <div className="min-w-0 flex-1">
            <label htmlFor="settings-language" className="block text-sm font-semibold text-gray-900">Language</label>
            <p className="mt-0.5 text-xs text-gray-500">Choose the language used across SUQ.</p>
          </div>
          <select id="settings-language" value={language} onChange={(event) => setLanguage(event.target.value)} className="max-w-[130px] rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm text-gray-800 focus:border-suqteal focus:outline-none focus:ring-2 focus:ring-suqteal/20">
            <option value="en">English</option>
            <option value="mt">Malti</option>
          </select>
        </div>
        <div className="flex items-center gap-3 px-3 py-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-gray-600"><MapPin size={19} /></span>
          <div className="min-w-0 flex-1">
            <label htmlFor="settings-location" className="block text-sm font-semibold text-gray-900">Default location</label>
            <p className="mt-0.5 text-xs text-gray-500">Your preferred area for browsing listings.</p>
          </div>
          <input id="settings-location" value={settings.defaultLocation} onChange={(event) => update('defaultLocation', event.target.value)} placeholder="e.g. Mosta" className="w-[116px] rounded-lg border border-gray-200 px-2 py-2 text-sm focus:border-suqteal focus:outline-none focus:ring-2 focus:ring-suqteal/20 sm:w-40" />
        </div>
        <div className="flex items-center gap-3 px-3 py-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-gray-600"><Search size={19} /></span>
          <div className="min-w-0 flex-1">
            <label htmlFor="settings-radius" className="block text-sm font-semibold text-gray-900">Search radius</label>
            <p className="mt-0.5 text-xs text-gray-500">Preferred distance from your default location.</p>
          </div>
          <select id="settings-radius" value={settings.searchRadius} onChange={(event) => update('searchRadius', event.target.value)} className="max-w-[120px] rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm text-gray-800 focus:border-suqteal focus:outline-none focus:ring-2 focus:ring-suqteal/20">
            <option value="5">5 km</option>
            <option value="10">10 km</option>
            <option value="25">25 km</option>
            <option value="50">50 km</option>
            <option value="100">100 km</option>
          </select>
        </div>
        <div className="flex items-center gap-3 px-3 py-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-gray-600"><SlidersHorizontal size={19} /></span>
          <div className="min-w-0 flex-1">
            <label htmlFor="settings-sort" className="block text-sm font-semibold text-gray-900">Default sorting</label>
            <p className="mt-0.5 text-xs text-gray-500">How listings should be ordered.</p>
          </div>
          <select id="settings-sort" value={settings.sortOrder} onChange={(event) => update('sortOrder', event.target.value)} className="max-w-[135px] rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm text-gray-800 focus:border-suqteal focus:outline-none focus:ring-2 focus:ring-suqteal/20">
            <option value="newest">Newest first</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
          </select>
        </div>
        <p className="px-3 pt-1 text-xs text-gray-400">Search preferences are saved on this device. Applying them automatically to every search will be completed in a later update.</p>
      </Section>

      <Section title="Help & information">
        <SettingsRow icon={CircleHelp} title="Help & Support" description="Get in touch with the SUQ team" to="/contact" />
        <SettingsRow icon={Info} title="About SUQ" description="Learn more about the marketplace" to="/about" />
      </Section>

      <div className="px-1 text-center text-xs text-gray-400">SUQ · Marketplace for Malta</div>
    </div>
  );
};

export default Settings;
