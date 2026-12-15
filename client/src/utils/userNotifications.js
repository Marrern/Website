export const getUserNotificationText = (notification, { t, formatCurrency, formatDate }) => {
  const data = notification.data || {};
  const title = data.listing_title || notification.listing_title || t('userNotifications.listing_fallback');
  const name = notification.actor_name || t('userNotifications.someone');

  if (notification.type === 'message') {
    return t('userNotifications.message', { name, title });
  }
  if (notification.type === 'offer') {
    return t('userNotifications.offer', { name, title, amount: formatCurrency(data.amount) });
  }
  if (notification.type === 'saved_search_match') {
    return t('userNotifications.saved_search_match', {
      name: data.search_name || t('userNotifications.saved_search_fallback'),
      title,
    });
  }
  if (notification.type === 'favorite_price_drop') {
    return t('userNotifications.favorite_price_drop', {
      title,
      oldPrice: formatCurrency(data.old_price),
      newPrice: formatCurrency(data.new_price),
    });
  }
  if (notification.type === 'listing_expiring') {
    return t('userNotifications.listing_expiring', {
      title,
      date: formatDate(new Date(data.expires_at || notification.created_at)),
    });
  }
  if (notification.type === 'listing_expired') {
    return t('userNotifications.listing_expired', {
      title,
      date: formatDate(new Date(data.renew_by || notification.created_at)),
    });
  }
  return t('userNotifications.generic', { title });
};

export const getUserNotificationPath = (notification) => {
  if (notification.type === 'message' || notification.type === 'offer') return '/messages';
  if (notification.type === 'listing_expiring' || notification.type === 'listing_expired') return '/my-listings';
  if (notification.target_type === 'listing' && notification.target_id) {
    return `/listings/${encodeURIComponent(notification.target_id)}`;
  }
  return '/notifications';
};
