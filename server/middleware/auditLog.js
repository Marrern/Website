const AuditLog = require('../models/AuditLog');
const Listing = require('../models/Listing');
const User = require('../models/User');

function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function getChanges(oldObj, newObj, allowedFields = null) {
  const changes = {};
  const keys = new Set([...Object.keys(oldObj || {}), ...Object.keys(newObj || {})]);
  for (const key of keys) {
    if (allowedFields && !allowedFields.has(key)) continue;
    if (!deepEqual(oldObj?.[key], newObj?.[key]) && key !== 'updated_at') {
      changes[key] = { from: oldObj?.[key], to: newObj?.[key] };
    }
  }
  return changes;
}

const auditDetails = (req) => {
  const fullPath = req.baseUrl + req.path;
  const segments = fullPath.split('/').filter(Boolean);
  if (segments[0] !== 'api') return null;

  const resource = segments[1];
  const endpoint = segments[2];
  const method = req.method;
  const verb = method === 'POST' ? 'created' : method === 'DELETE' ? 'deleted' : 'updated';

  if (resource === 'listings') {
    if (endpoint === 'report') return null;
    if (segments[3] === 'report') return null;
    if (method === 'POST' && !endpoint) {
      return { action: 'listing.created', targetType: 'listing', summary: 'Created a listing', captureBody: true };
    }
    if (endpoint && segments[3] === 'renew' && method === 'POST') {
      return { action: 'listing.renewed', targetType: 'listing', targetId: endpoint, summary: 'Renewed a listing', captureBody: true };
    }
    if (endpoint && segments[3] === 'status' && method === 'PATCH') {
      return {
        action: 'listing.status_changed',
        targetType: 'listing',
        targetId: endpoint,
        summary: `Changed listing status to ${req.body?.status || 'updated'}`,
        captureBody: true,
      };
    }
    if (endpoint && endpoint !== 'recent' && endpoint !== 'user' && ['PUT', 'PATCH', 'DELETE'].includes(method)) {
      return {
        action: `listing.${verb}`,
        targetType: 'listing',
        targetId: endpoint,
        summary: `${verb === 'deleted' ? 'Deleted' : 'Updated'} a listing`,
        captureBody: true,
        isUpdate: ['PUT', 'PATCH'].includes(method),
      };
    }
    return null;
  }

  if (resource === 'users') {
    if (endpoint === 'profile' && ['PUT', 'PATCH'].includes(method)) {
      return { action: 'profile.updated', targetType: 'user', targetId: req.user?.id, summary: 'Updated a profile', captureBody: true, isUpdate: true };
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
    if (endpoint === 'profile' && segments[3] && (segments[3] === 'avatar' || segments[3] === 'banner') && method === 'POST') {
      return { action: `profile.${segments[3]}_updated`, targetType: 'user', targetId: req.user?.id, summary: `Updated profile ${segments[3]}`, captureBody: true };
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

  if (resource === 'admin') {
    if (endpoint === 'listings' && segments[3] && ['PATCH'].includes(method)) {
      return { action: 'admin.listing_status_changed', targetType: 'listing', targetId: segments[3], summary: 'Admin changed listing status', captureBody: true, isUpdate: true };
    }
    if (endpoint === 'users' && segments[3] && ['PATCH'].includes(method)) {
      return { action: 'admin.user_updated', targetType: 'user', targetId: segments[3], summary: 'Admin updated user', captureBody: true, isUpdate: true };
    }
    if (endpoint === 'users' && segments[3] === 'role' && method === 'PATCH') {
      return { action: 'admin.user_role_changed', targetType: 'user', targetId: segments[3], summary: 'Admin changed user role', captureBody: true };
    }
    if (endpoint === 'reports' && segments[3] && method === 'PATCH') {
      return { action: 'admin.report_actioned', targetType: 'report', targetId: segments[3], summary: 'Admin actioned report', captureBody: true };
    }
  }

  return null;
};

const auditLogMiddleware = async (req, res, next) => {
  const details = auditDetails(req);
  if (!details) return next();

  let oldResource = null;
  if (details.isUpdate && details.targetId) {
    try {
      if (details.targetType === 'listing') {
        oldResource = await Listing.findById(details.targetId);
      } else if (details.targetType === 'user') {
        oldResource = await User.findById(details.targetId);
      }
    } catch (e) {
      // ignore
    }
  }

  res.once('finish', () => {
    if (res.statusCode < 200 || res.statusCode >= 300 || !req.user?.id) return;
    void (async () => {
      let auditDetailsData = { ...details };
      delete auditDetailsData.captureBody;
      delete auditDetailsData.isUpdate;

      let extraDetails = {
        requestContext: {
          ip: req.ip || req.socket?.remoteAddress || null,
          userAgent: req.get('user-agent') || null,
        },
      };
      if (details.captureBody && req.body) {
        extraDetails = { ...extraDetails, requestBody: req.body };
      }
      if (details.isUpdate && oldResource) {
        try {
          let newResource = null;
          if (details.targetType === 'listing') {
            newResource = await Listing.findById(details.targetId);
          } else if (details.targetType === 'user') {
            newResource = await User.findById(details.targetId);
          }
          if (newResource) {
            const allowedFields = details.targetType === 'listing'
              ? new Set(['title', 'price', 'description', 'category_id', 'status', 'location', 'location_latitude', 'location_longitude', 'attributes', 'vehicle_details', 'images'])
              : new Set(['name', 'phone', 'location', 'bio', 'avatar', 'banner', 'phone_visible', 'email_visible', 'location_visible']);
            const changes = getChanges(oldResource, newResource, allowedFields);
            if (Object.keys(changes).length > 0) {
              extraDetails = { ...extraDetails, changes };
            }
          }
        } catch (e) {
          // ignore
        }
      }

      await AuditLog.record({
        ...auditDetailsData,
        actorId: req.user.id,
        details: extraDetails,
      });
    })().catch((error) => {
      console.error('Failed to record audit event:', error);
    });
  });

  return next();
};

module.exports = auditLogMiddleware;
