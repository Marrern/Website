import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCheck } from 'lucide-react';
import { toast } from 'react-hot-toast';
import api from '../services/api';
import { useLanguage } from '../context/LanguageContext';
import { NotificationsSkeleton } from '../components/LoadingSkeletons';
import { EmptyState, ErrorState } from '../components/AsyncState';
import { getUserNotificationPath, getUserNotificationText } from '../utils/userNotifications';

const Notifications = () => {
  const { t, formatCurrency, formatDate, formatTimeAgo } = useLanguage();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const navigate = useNavigate();

  const loadNotifications = useCallback(() => {
    setLoading(true);
    api.get('/users/notifications', { params: { limit: 100 } })
      .then((response) => {
        setNotifications(response.data.notifications || []);
        setUnreadCount(response.data.unreadCount || 0);
        setLoadError('');
      })
      .catch((error) => {
        console.error('Failed to load user notifications', error);
        setLoadError(t('userNotifications.load_failed'));
        toast.error(t('userNotifications.load_failed'));
      })
      .finally(() => setLoading(false));
  }, [t]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const markAllRead = async () => {
    try {
      const response = await api.patch('/users/notifications/read-all');
      setNotifications((current) => current.map((notification) => ({
        ...notification,
        read_at: notification.read_at || new Date().toISOString(),
      })));
      setUnreadCount(response.data.unreadCount || 0);
    } catch (error) {
      console.error('Failed to mark all user notifications as read', error);
      toast.error(t('userNotifications.load_failed'));
    }
  };

  const openNotification = async (notification) => {
    if (!notification.read_at) {
      try {
        await api.patch(`/users/notifications/${encodeURIComponent(notification.id)}/read`);
        setNotifications((current) => current.map((item) => (
          item.id === notification.id ? { ...item, read_at: new Date().toISOString() } : item
        )));
        setUnreadCount((count) => Math.max(0, count - 1));
      } catch (error) {
        console.error('Failed to mark user notification as read', error);
        toast.error(t('userNotifications.load_failed'));
        return;
      }
    }
    navigate(getUserNotificationPath(notification));
  };

  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('userNotifications.title')}</h1>
          <p className="mt-1 text-sm text-gray-600">{t('userNotifications.unread_summary', { count: unreadCount })}</p>
        </div>
        <button
          type="button"
          onClick={markAllRead}
          disabled={unreadCount === 0}
          className="btn-secondary inline-flex items-center gap-2 px-4 py-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CheckCheck size={16} /> {t('userNotifications.mark_all_read')}
        </button>
      </div>
      {loading ? (
        <NotificationsSkeleton />
      ) : loadError ? (
        <ErrorState title={t('userNotifications.load_failed')} description={loadError} onRetry={loadNotifications} />
      ) : notifications.length === 0 ? (
        <EmptyState icon={CheckCheck} title={t('userNotifications.empty')} description="You’re all caught up. New activity will appear here." />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
          {notifications.map((notification) => (
            <button
              key={notification.id}
              type="button"
              onClick={() => openNotification(notification)}
              className={`block w-full border-b border-gray-100 p-4 text-left last:border-b-0 hover:bg-gray-50 ${
                notification.read_at ? 'bg-white' : 'bg-emerald-50/60'
              }`}
            >
              <span className="block font-medium text-gray-900">
                {getUserNotificationText(notification, { t, formatCurrency, formatDate })}
              </span>
              <time className="mt-1 block text-xs text-gray-500">
                {formatDate(new Date(notification.created_at))} · {formatTimeAgo(new Date(notification.created_at))}
              </time>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};

export default Notifications;
