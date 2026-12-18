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
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex justify-center px-3 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] md:hidden"
    >
      <nav
        aria-label={isMaltese ? 'Navigazzjoni ewlenija' : 'Main navigation'}
        className="pointer-events-auto w-full max-w-lg rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-[0_8px_32px_rgba(15,23,42,0.14)] backdrop-blur-xl"
      >
        <div className="grid h-[4.25rem] grid-cols-5">
          {items.map(({ to, label, Icon, end, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              aria-label={label}
              className={({ isActive }) => [
                'relative mx-0.5 flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1',
                'transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-suqteal focus-visible:ring-offset-2',
                isActive ? 'bg-emerald-50 text-suqteal' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800',
              ].join(' ')}
            >
              {({ isActive }) => (
                <>
                  <span className="relative flex h-6 items-center justify-center">
                    <Icon
                      size={22}
                      strokeWidth={isActive ? 2.35 : 1.85}
                      aria-hidden="true"
                    />
                    {badge > 0 && (
                      <span className="absolute -right-3 -top-2 min-w-4 rounded-full bg-red-600 px-1 text-center text-[9px] font-bold leading-4 text-white shadow-sm">
                        {badge > 99 ? '99+' : badge}
                      </span>
                    )}
                  </span>
                  <span className={`max-w-full truncate text-[10px] leading-4 sm:text-[11px] ${isActive ? 'font-semibold' : 'font-medium'}`}>
                    {label}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
};

export default MobileBottomNav;
