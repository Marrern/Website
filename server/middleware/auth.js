const jwt = require('jsonwebtoken');
const User = require('../models/User');

const JWT_SECRET = process.env.JWT_SECRET || 'placeholder-secret-key-change-in-production';

const authMiddleware = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authentication required' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findByIdAsync(decoded.userId);
    if (!user || !user.email_verified) {
      return res.status(403).json({ message: 'Email verification is required' });
    }
    if (user.is_suspended) {
      return res.status(403).json({
        code: 'ACCOUNT_SUSPENDED',
        message: 'This account has been suspended. Contact support if you believe this is a mistake.',
      });
    }
    req.user = {
      id: user.id,
      email: user.email,
      is_admin: Boolean(user.is_admin),
      is_owner: Boolean(user.is_owner),
    };
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
};

const adminMiddleware = (req, res, next) => {
  if (!req.user?.is_admin) {
    return res.status(403).json({ message: 'Administrator access is required.' });
  }
  return next();
};

const ownerMiddleware = (req, res, next) => {
  if (!req.user?.is_owner) {
    return res.status(403).json({ message: 'Owner access is required.' });
  }
  return next();
};

module.exports = { authMiddleware, adminMiddleware, ownerMiddleware, JWT_SECRET };