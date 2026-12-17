import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';
import { Globe2, Menu, Plus, Search, X, ChevronDown, Home, Compass, LayoutGrid, Info, UserRound, ClipboardList, MessageCircle, Heart, LogIn, UserPlus } from 'lucide-react';
import AdminNotificationBell from './AdminNotificationBell';
import UserNotificationBell from './UserNotificationBell';

const MenuLink = ({ to, icon: Icon, label, active, onClick, badge = 0 }) => (
  <Link to={to} onClick={onClick} className={`mb-1 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${active ? 'bg-emerald-50 text-emerald-800' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-950'}`}>
    <Icon size={17} className="shrink-0 text-gray-400" />
    <span className="min-w-0 flex-1">{label}</span>
    {badge > 0 && <span className="rounded-full bg-emerald-800 px-2 py-0.5 text-[10px] font-bold text-white">{badge > 99 ? '99+' : badge}</span>}
  </Link>
);

const Navbar = ({ user }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [categories, setCategories] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [unreadMessages, setUnreadMessages] = useState(0);
  const location = useLocation();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { language, setLanguage, t, categoryName } = useLanguage();

  useEffect(() => {
    if (!user?.id) {
      setUnreadMessages(0);
      return undefined;
    }
    const refreshUnread = () => api.get('/messages/unread-count')
      .then((response) => setUnreadMessages(Number(response.data.count) || 0))
      .catch(() => {});
    refreshUnread();
    const intervalId = window.setInterval(refreshUnread, 20000);
    return () => window.clearInterval(intervalId);
  }, [user?.id, location.pathname]);

  useEffect(() => {
    api.getCached('/categories')
      .then((response) => setCategories(response.data.categories || []))
      .catch((error) => console.error('Failed to load category navigation', error));
  }, []);

  const closeMenus = () => {
    setMenuOpen(false);
    setLanguageOpen(false);
  };

  const handleSearch = (event) => {
    event.preventDefault();
    const query = searchQuery.trim();
    if (!query) return;
    navigate(`/search?q=${encodeURIComponent(query)}`);
    closeMenus();
  };

  const isActive = (path) => path === '/'
    ? location.pathname === '/'
    : location.pathname === path || location.pathname.startsWith(`${path}/`);

  const linkClass = (path) => `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
    isActive(path) ? 'bg-emerald-50 text-suqteal' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
  }`;

  return (
    <nav className="sticky top-0 z-50 border-b border-gray-200 bg-white shadow-sm">
      <div className="container relative mx-auto px-4">
        <div className="flex h-16 items-center gap-3">
          <Link to="/" onClick={closeMenus} aria-label="SUQ home" className="flex shrink-0 items-center">
            <img src="/suq-logo.svg" alt="SUQ" className="h-10 w-auto max-w-[148px] object-contain sm:h-11 sm:max-w-[168px]" />
          </Link>

          <form onSubmit={handleSearch} className="relative mx-auto hidden w-full max-w-sm flex-1 md:block">
            <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              aria-label={t('nav.search_label')}
              className="input py-2 pl-10 pr-16"
              placeholder={t('nav.search_placeholder')}
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
            <button type="submit" className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-medium text-maltablue">
              {t('nav.search')}
            </button>
          </form>



          {user && <UserNotificationBell user={user} />}
          {user?.is_admin && <AdminNotificationBell user={user} />}

          <div className="relative ml-auto xl:ml-0">
            <button
              type="button"
              aria-label={t('language.select')}
              aria-haspopup="menu"
              aria-expanded={languageOpen}
              onClick={() => setLanguageOpen(!languageOpen)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
            >
              <Globe2 size={18} aria-hidden="true" />
              <span>{language === 'mt' ? t('language.maltese') : t('language.english')}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            {languageOpen && (
              <div role="menu" aria-label={t('language.label')} className="absolute right-0 top-full z-50 mt-2 min-w-36 rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
                {['en', 'mt'].map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="menuitemradio"
                    aria-checked={language === option}
                    onClick={() => {
                      setLanguage(option);
                      setLanguageOpen(false);
                    }}
                    className={`w-full rounded-md px-3 py-2 text-left text-sm ${
                      language === option ? 'bg-emerald-50 font-semibold text-suqteal' : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    {option === 'en' ? t('language.english') : t('language.maltese')}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            aria-label={menuOpen ? t('nav.close_menu') : t('nav.open_menu')}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
            className="ml-1 rounded-lg p-2 text-gray-600 hover:bg-gray-100"
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>

        {menuOpen && (
          <div className="absolute left-1/2 top-full z-50 mt-2 w-[min(94vw,760px)] -translate-x-1/2 rounded-2xl border border-gray-200 bg-white p-4 shadow-xl animate-slide-down sm:p-5">
            <form onSubmit={handleSearch} className="relative mb-4">
              <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                aria-label={t('nav.search_label')}
                className="input py-2 pl-10 pr-16"
                placeholder={t('nav.search_placeholder')}
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
              <button type="submit" className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-maltablue">
                {t('nav.search')}
              </button>
            </form>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <section className="sm:col-span-1">
                <p className="mb-2 px-2 text-[11px] font-bold uppercase tracking-wider text-gray-400">{language === 'mt' ? 'Ibda hawn' : 'Get started'}</p>
                <Link to="/create-listing" onClick={closeMenus} className="mb-2 flex min-h-14 items-center gap-3 rounded-xl bg-emerald-800 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-900">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15"><Plus size={19} /></span>
                  <span>{t('nav.post_ad')}<span className="mt-0.5 block text-xs font-normal text-emerald-100">{language === 'mt' ? 'Poġġi reklam ġdid' : 'Create a new listing'}</span></span>
                </Link>
                <MenuLink to="/" icon={Home} label={t('nav.home')} active={isActive('/')} onClick={closeMenus} />
                <MenuLink to="/search" icon={Compass} label={t('nav.browse_listings')} active={isActive('/search')} onClick={closeMenus} />
                <MenuLink to="/categories" icon={LayoutGrid} label={t('nav.categories')} active={isActive('/categories')} onClick={closeMenus} />
              </section>

              {user && <section>
                <p className="mb-2 px-2 text-[11px] font-bold uppercase tracking-wider text-gray-400">{language === 'mt' ? 'L-attività tiegħek' : 'Your activity'}</p>
                <MenuLink to="/my-listings" icon={ClipboardList} label={t('nav.my_listings')} active={isActive('/my-listings')} onClick={closeMenus} />
                <MenuLink to="/messages" icon={MessageCircle} label={t('nav.messages')} active={isActive('/messages')} onClick={closeMenus} badge={unreadMessages} />
                <MenuLink to="/favorites" icon={Heart} label={t('nav.favorites')} active={isActive('/favorites')} onClick={closeMenus} />
              </section>}

              <section>
                <p className="mb-2 px-2 text-[11px] font-bold uppercase tracking-wider text-gray-400">{language === 'mt' ? 'Informazzjoni u kont' : 'More & account'}</p>
                <MenuLink to="/about" icon={Info} label={language === 'mt' ? 'Dwar SUQ' : 'About SUQ'} active={isActive('/about')} onClick={closeMenus} />
                {user ? (
                  <>
                    <MenuLink to="/profile" icon={UserRound} label={t('nav.profile')} active={isActive('/profile')} onClick={closeMenus} />
                    <button type="button" onClick={() => { logout(); closeMenus(); }} className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-red-600 transition hover:bg-red-50">
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></svg> {t('nav.sign_out')}
                    </button>
                  </>
                ) : (
                  <>
                    <MenuLink to="/login" icon={LogIn} label={t('nav.sign_in')} active={isActive('/login')} onClick={closeMenus} />
                    <MenuLink to="/register" icon={UserPlus} label={t('nav.register')} active={isActive('/register')} onClick={closeMenus} />
                  </>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
};

export default Navbar;
