const AuditLog = require('../models/AuditLog');

const auditDetails = (req) => {
  const segments = req.path.split('/').filter(Boolean);
  if (segments[0] !== 'api') return null;

  const resource = segments[1];
  const endpoint = segments[2];
  const method = req.method;
  const verb = method === 'POST' ? 'created' : method === 'DELETE' ? 'deleted' : 'updated';

  if (resource === 'listings') {
    if (endpoint === 'report') return null;
    if (segments[3] === 'report') return null;
    if (method === 'POST' && !endpoint) {
      return { action: 'listing.created', targetType: 'listing', summary: 'Created a listing' };
    }
    if (endpoint && segments[3] === 'renew' && method === 'POST') {
      return { action: 'listing.renewed', targetType: 'listing', targetId: endpoint, summary: 'Renewed a listing' };
    }
    if (endpoint && segments[3] === 'status' && method === 'PATCH') {
      return {
        action: 'listing.status_changed',
        targetType: 'listing',
        targetId: endpoint,
        summary: `Changed listing status to ${req.body?.status || 'updated'}`,
      };
    }
    if (endpoint && endpoint !== 'recent' && endpoint !== 'user' && ['PUT', 'PATCH', 'DELETE'].includes(method)) {
      return {
        action: `listing.${verb}`,
        targetType: 'listing',
        targetId: endpoint,
        summary: `${verb === 'deleted' ? 'Deleted' : 'Updated'} a listing`,
      };
    }
    return null;
  }

  if (resource === 'users') {
    if (endpoint === 'profile' && ['PUT', 'PATCH'].includes(method)) {
      return { action: 'profile.updated', targetType: 'user', targetId: req.user?.id, summary: 'Updated a profile' };
    }
    if (endpoint === 'favorites' && ['POST', 'DELETE'].includes(method)) {
      return {
        action: `favorite.${verb}`,
        targetType: 'listing',
        targetId: segments[3],
        summary: `${verb === 'deleted' ? 'Removed' : 'Saved'} a favorite listing`,
      };
    }
    if (endpoint === 'saved-searches' && ['POST', 'DELETE'].includes(method)) {
      return {
        action: `saved_search.${verb}`,
        targetType: 'saved_search',
        targetId: segments[3],
        summary: `${verb === 'deleted' ? 'Removed' : 'Created'} a saved search`,
      };
    }
    if (endpoint === 'phone-verification' && segments[3] === 'confirm' && method === 'POST') {
      return { action: 'phone.verified', targetType: 'user', targetId: req.user?.id, summary: 'Verified a phone number' };
    }
    return null;
  }

  if (resource === 'messages') {
    if (endpoint === 'conversations' && method === 'POST') {
      return {
        action: 'conversation.created',
        targetType: 'listing',
        targetId: req.body?.listing_id,
        summary: 'Started a conversation',
      };
    }
    if (!endpoint && method === 'POST') {
      return {
        action: 'message.sent',
        targetType: 'listing',
        targetId: req.body?.listing_id,
        summary: 'Sent a marketplace message',
      };
    }
    if (endpoint === 'conversation' && segments[4] === 'offers' && method === 'POST') {
      return { action: 'offer.created', targetType: 'listing', targetId: segments[3], summary: 'Created an offer' };
    }
    if (endpoint === 'offers' && segments[4] === 'respond' && method === 'PUT') {
      return { action: 'offer.responded', targetType: 'offer', targetId: segments[3], summary: 'Responded to an offer' };
    }
    if (endpoint === 'sales' && segments[4] === 'confirm' && method === 'PUT') {
      return { action: 'sale.confirmed', targetType: 'sale', targetId: segments[3], summary: 'Confirmed a sale' };
    }
    if (endpoint === 'sales' && segments[4] === 'reviews' && method === 'POST') {
      return { action: 'sale.reviewed', targetType: 'sale', targetId: segments[3], summary: 'Submitted a sale review' };
    }
  }

  return null;
};

const auditLogMiddleware = (req, res, next) => {
  const details = auditDetails(req);
  if (!details) return next();

  res.once('finish', () => {
    if (res.statusCode < 200 || res.statusCode >= 300 || !req.user?.id) return;
    try {
      AuditLog.record({
        ...details,
        actorId: req.user.id,
      });
    } catch (error) {
      console.error('Failed to record audit event:', error);
    }
  });

  return next();
};

module.exports = auditLogMiddleware;
