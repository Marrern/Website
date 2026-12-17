import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Home, Search, Heart, MessageCircle, User } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

const MobileBottomNav = () => {
  const { user } = useAuth();
  const { language } = useLanguage();
  const location = useLocation();
  const [unreadMessages, setUnreadMessages] = useState(0);
  const isMaltese = language === 'mt';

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

  const items = [
    { to: '/', label: isMaltese ? 'Bidu' : 'Home', Icon: Home, end: true },
    { to: '/search', label: isMaltese ? 'Fittex' : 'Search', Icon: Search },
    { to: '/favorites', label: isMaltese ? 'Favoriti' : 'Favorite', Icon: Heart },
    { to: '/messages', label: isMaltese ? 'Messaġġi' : 'Messages', Icon: MessageCircle, badge: unreadMessages },
    { to: '/profile', label: isMaltese ? 'Profil' : 'Profile', Icon: User },
  ];

  return (
    <nav aria-label={isMaltese ? 'Navigazzjoni ewlenija' : 'Main navigation'} className="fixed inset-x-0 bottom-0 z-[60] border-t border-gray-200 bg-white/95 shadow-[0_-4px_18px_rgba(15,23,42,0.08)] backdrop-blur-md md:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="mx-auto grid h-16 max-w-lg grid-cols-5">
        {items.map(({ to, label, Icon, end, badge }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            aria-label={label}
            className={({ isActive }) => `relative flex min-w-0 flex-col items-center justify-center gap-1 px-1 text-[10px] font-medium transition-colors ${isActive ? 'text-suqteal' : 'text-gray-500 hover:text-gray-800'}`}
          >
            {({ isActive }) => (
              <>
                <span className="relative flex h-6 items-center justify-center">
                  <Icon size={22} strokeWidth={isActive ? 2.5 : 1.9} aria-hidden="true" />
                  {badge > 0 && <span className="absolute -right-3 -top-2 min-w-4 rounded-full bg-red-600 px-1 text-center text-[9px] font-bold leading-4 text-white">{badge > 99 ? '99+' : badge}</span>}
                </span>
                <span className="max-w-full truncate">{label}</span>
                {isActive && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-suqteal" />}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
};

export default MobileBottomNav;
