import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import api from '../services/api';
import { useLanguage } from '../context/LanguageContext';

const AdminNotificationBell = ({ user }) => {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const { t, formatTimeAgo } = useLanguage();

  useEffect(() => {
    if (!user?.is_admin) return undefined;
    let active = true;
    const load = () => {
      api.get('/admin/notifications')
        .then((response) => {
          if (!active) return;
          setNotifications(response.data.notifications || []);
          setUnreadCount(response.data.unreadCount || 0);
          setLoadError('');
        })
        .catch((error) => {
          if (!active) return;
          console.error('Failed to load admin notifications', error);
          setLoadError(t('admin.notifications_failed'));
        });
    };

    load();
    const intervalId = window.setInterval(load, 30000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [user?.is_admin, t]);

  if (!user?.is_admin) return null;

  const markAllRead = async () => {
    setBusy(true);
    try {
      const response = await api.patch('/admin/notifications/read-all');
      setNotifications(response.data.notifications || []);
      setUnreadCount(response.data.unreadCount || 0);
    } catch (error) {
      console.error('Failed to mark admin notifications as read', error);
      setLoadError(t('admin.notifications_failed'));
    } finally {
      setBusy(false);
    }
  };

  const openNotification = async (notification) => {
    if (!notification.read_at) {
      try {
        await api.patch(`/admin/notifications/${encodeURIComponent(notification.id)}/read`);
        setNotifications((current) => current.map((item) => (
          item.id === notification.id ? { ...item, read_at: new Date().toISOString() } : item
        )));
        setUnreadCount((count) => Math.max(0, count - 1));
      } catch (error) {
        console.error('Failed to mark admin notification as read', error);
        setLoadError(t('admin.notifications_failed'));
        return;
      }
    }

    setOpen(false);
    navigate(notification.type === 'report' ? '/admin?tab=reports' : '/admin?tab=audit');
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={t('admin.notifications_count', { count: unreadCount })}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="relative rounded-lg p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
      >
        <Bell size={19} aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-4 text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <div className="fixed left-1/2 top-[5.25rem] z-[60] w-[calc(100vw-2rem)] max-w-80 -translate-x-1/2 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl sm:absolute sm:left-auto sm:right-0 sm:top-full sm:z-50 sm:mt-2 sm:w-80 sm:max-w-[90vw] sm:translate-x-0">
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <h2 className="font-semibold text-gray-900">{t('admin.notifications')}</h2>
            <button
              type="button"
              onClick={markAllRead}
              disabled={busy || unreadCount === 0}
              className="inline-flex items-center gap-1 text-xs font-medium text-suqteal disabled:cursor-not-allowed disabled:text-gray-400"
            >
              <CheckCheck size={14} /> {t('admin.mark_all_read')}
            </button>
          </div>
          {loadError && <p role="alert" className="px-4 py-2 text-sm text-red-700">{loadError}</p>}
          <div className="max-h-96 overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-gray-500">{t('admin.no_notifications')}</p>
            ) : notifications.map((notification) => (
              <button
                key={notification.id}
                type="button"
                onClick={() => openNotification(notification)}
                className={`block w-full border-b border-gray-100 px-4 py-3 text-left last:border-b-0 hover:bg-gray-50 ${
                  notification.read_at ? 'bg-white' : 'bg-emerald-50/60'
                }`}
              >
                <span className="block text-sm font-medium text-gray-900">
                  {notification.type === 'report' ? t('admin.notification_report') : t('admin.notification_audit')}
                </span>
                <span className="mt-1 block text-xs text-gray-500">{formatTimeAgo(new Date(notification.created_at))}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminNotificationBell;
