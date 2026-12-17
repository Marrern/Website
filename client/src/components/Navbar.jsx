import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import api from '../services/api';
import { Globe2, LogOut, Menu, Plus, Search, X, ChevronDown } from 'lucide-react';
import AdminNotificationBell from './AdminNotificationBell';
import UserNotificationBell from './UserNotificationBell';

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
    setCategoriesOpen(false);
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
      <div className="container mx-auto px-4">
        <div className="flex h-16 items-center gap-3">
          <Link to="/" onClick={closeMenus} className="flex shrink-0 items-center gap-2 text-xl font-bold text-maltablue">
            <span className="flex items-center justify-center rounded-lg bg-maltagold p-2">
              <span className="font-black text-maltablue">S</span>
            </span>
            <span>Suq</span>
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

          <div className="ml-auto hidden items-center gap-1 xl:flex">
            <Link to="/" onClick={closeMenus} className={linkClass('/')}>{t('nav.home')}</Link>
            <Link to="/search" onClick={closeMenus} className={linkClass('/search')}>{t('nav.browse')}</Link>
            <Link to="/categories" onClick={closeMenus} className={linkClass('/categories')}>{t('nav.categories')}</Link>
            <Link to="/about" onClick={closeMenus} className={linkClass('/about')}>About</Link>

            {user && (
              <>
                <Link to="/profile" onClick={closeMenus} className={linkClass('/profile')}>{t('nav.profile')}</Link>
                <Link to="/my-listings" onClick={closeMenus} className={linkClass('/my-listings')}>{t('nav.my_listings')}</Link>
                <Link to="/messages" onClick={closeMenus} className={linkClass('/messages')}>
                  <span className="inline-flex items-center gap-2">{t('nav.messages')}
                    {unreadMessages > 0 && <span className="min-w-5 rounded-full bg-maltablue px-1.5 py-0.5 text-center text-[10px] font-bold text-white">{unreadMessages > 99 ? '99+' : unreadMessages}</span>}
                  </span>
                </Link>
                <Link to="/favorites" onClick={closeMenus} className={linkClass('/favorites')}>{t('nav.favorites')}</Link>
              </>
            )}

            <Link to="/create-listing" onClick={closeMenus} className="btn-nav gap-2">
              <Plus size={16} /> {t('nav.post_ad')}
            </Link>
            {user ? (
              <button
                type="button"
                onClick={() => { logout(); closeMenus(); }}
                aria-label={t('nav.sign_out')}
                className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
              >
                <LogOut size={18} />
              </button>
            ) : (
              <>
                <Link to="/login" onClick={closeMenus} className={linkClass('/login')}>{t('nav.sign_in')}</Link>
                <Link to="/register" onClick={closeMenus} className={linkClass('/register')}>{t('nav.register')}</Link>
              </>
            )}
          </div>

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
            className="ml-1 rounded-lg p-2 text-gray-600 hover:bg-gray-100 xl:hidden"
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>

        {menuOpen && (
          <div className="space-y-3 border-t border-gray-200 py-4 xl:hidden animate-slide-down">
            <form onSubmit={handleSearch} className="relative md:hidden">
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
            <div className="grid grid-cols-2 gap-1">
              <Link to="/create-listing" onClick={closeMenus} className="btn-nav gap-2">
                <Plus size={16} /> {t('nav.post_ad')}
              </Link>
              <Link to="/" onClick={closeMenus} className={linkClass('/')}>{t('nav.home')}</Link>
              <Link to="/search" onClick={closeMenus} className={linkClass('/search')}>{t('nav.browse_listings')}</Link>
              <Link to="/about" onClick={closeMenus} className={linkClass('/about')}>About</Link>
              <Link to="/categories" onClick={closeMenus} className={linkClass('/categories')}>{t('nav.categories')}</Link>
              {user ? (
                <>
                  <Link to="/profile" onClick={closeMenus} className={linkClass('/profile')}>{t('nav.profile')}</Link>
                  <Link to="/my-listings" onClick={closeMenus} className={linkClass('/my-listings')}>{t('nav.my_listings')}</Link>
                  <Link to="/messages" onClick={closeMenus} className={linkClass('/messages')}>
                    <span className="inline-flex items-center gap-2">{t('nav.messages')}
                      {unreadMessages > 0 && <span className="min-w-5 rounded-full bg-maltablue px-1.5 py-0.5 text-center text-[10px] font-bold text-white">{unreadMessages > 99 ? '99+' : unreadMessages}</span>}
                    </span>
                  </Link>
                  <Link to="/favorites" onClick={closeMenus} className={linkClass('/favorites')}>{t('nav.favorites')}</Link>
                  <button
                    type="button"
                    onClick={() => { logout(); closeMenus(); }}
                    className="rounded-lg px-3 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50"
                  >
                    {t('nav.sign_out')}
                  </button>
                </>
              ) : (
                <>
                  <Link to="/login" onClick={closeMenus} className={linkClass('/login')}>{t('nav.sign_in')}</Link>
                  <Link to="/register" onClick={closeMenus} className={linkClass('/register')}>{t('nav.register')}</Link>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </nav>
  );
};

export default Navbar;
