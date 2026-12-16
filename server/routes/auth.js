const crypto = require('crypto');
const express = require('express');
const router = express.Router();
require('../middleware/wrapAsyncRoutes')(router);
const { body, validationResult } = require('express-validator');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const EmailVerification = require('../models/EmailVerification');
const AuditLog = require('../models/AuditLog');
const db = require('../config/database');
const runTransaction = require('../services/runTransaction');
const { isSmtpConfigured, sendVerificationEmail, sendPasswordResetEmail } = require('../services/email');
const {
  isGoogleAuthConfigured,
  getClientBaseUrl,
  buildGoogleAuthUrl,
  exchangeGoogleCode,
  createExchangeCode,
  consumeExchangeCode,
} = require('../services/googleAuth');
const { JWT_SECRET } = require('../middleware/auth');

const OAUTH_STATE_COOKIE = 'suq_oauth_state';

const parseCookies = (cookieHeader) => {
  if (!cookieHeader) return {};
  return cookieHeader.split(';').reduce((cookies, part) => {
    const separatorIndex = part.indexOf('=');
    if (separatorIndex === -1) return cookies;
    const key = part.slice(0, separatorIndex).trim();
    const value = part.slice(separatorIndex + 1).trim();
    if (key) cookies[key] = decodeURIComponent(value);
    return cookies;
  }, {});
};

const serializeAuthUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  location: user.location,
  avatar: user.avatar,
  bio: user.bio,
  phone_visible: Boolean(user.phone_visible),
  email_visible: Boolean(user.email_visible),
  location_visible: Boolean(user.location_visible),
  is_verified: Boolean(user.is_verified),
  trusted_seller: user.trusted_seller === true || Number(user.trusted_seller) === 1,
  is_admin: Boolean(user.is_admin),
  is_owner: Boolean(user.is_owner),
  auth_provider: user.auth_provider || 'local',
  created_at: user.created_at,
});

const oauthErrorRedirect = (res, errorCode) => {
  const url = new URL('/login', getClientBaseUrl());
  url.searchParams.set('oauthError', errorCode);
  return res.redirect(url.toString());
};

router.get('/providers', (req, res) => {
  res.json({
    google: isGoogleAuthConfigured(),
    smtp: isSmtpConfigured(),
  });
});

router.get('/google', (req, res) => {
  if (!isGoogleAuthConfigured()) {
    return oauthErrorRedirect(res, 'google_not_configured');
  }

  const nonce = crypto.randomBytes(16).toString('hex');
  const state = jwt.sign({ nonce, purpose: 'google_oauth' }, JWT_SECRET, { expiresIn: '10m' });
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';

  res.cookie(OAUTH_STATE_COOKIE, nonce, {
    path: '/api/auth/google',
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    maxAge: 10 * 60 * 1000,
  });

  return res.redirect(buildGoogleAuthUrl(state));
});

router.get('/google/callback', async (req, res) => {
  const cookies = parseCookies(req.headers.cookie);
  const cookieNonce = cookies[OAUTH_STATE_COOKIE];
  res.clearCookie(OAUTH_STATE_COOKIE, { path: '/api/auth/google', httpOnly: true, sameSite: 'lax' });

  if (req.query.error) {
    return oauthErrorRedirect(res, 'google_cancelled');
  }

  const { code, state } = req.query;
  if (typeof code !== 'string' || !code || typeof state !== 'string' || !state || !cookieNonce) {
    return oauthErrorRedirect(res, 'google_state_invalid');
  }

  try {
    const decoded = jwt.verify(state, JWT_SECRET);
    if (decoded.purpose !== 'google_oauth' || decoded.nonce !== cookieNonce) {
      return oauthErrorRedirect(res, 'google_state_invalid');
    }
  } catch {
    return oauthErrorRedirect(res, 'google_state_invalid');
  }

  try {
    const profile = await exchangeGoogleCode(code);
    const outcome = await runTransaction(async () => {
      const result = await User.findOrCreateGoogleUser(profile);
      if (result.user && result.created) {
        await AuditLog.record({
          actorId: result.user.id,
          action: 'account.created',
          targetType: 'user',
          targetId: result.user.id,
          summary: 'A new account was created with Google',
        });
      }
      return result;
    });

    if (outcome.error === 'GOOGLE_ACCOUNT_MISMATCH') {
      return oauthErrorRedirect(res, 'google_account_mismatch');
    }
    if (!outcome.user) {
      return oauthErrorRedirect(res, 'google_failed');
    }
    if (outcome.user.is_suspended) {
      return oauthErrorRedirect(res, 'account_suspended');
    }

    const exchangeCode = createExchangeCode(outcome.user.id);
    const callbackUrl = new URL('/auth/google/callback', getClientBaseUrl());
    callbackUrl.searchParams.set('code', exchangeCode);
    return res.redirect(callbackUrl.toString());
  } catch (error) {
    console.error('Google OAuth callback error:', error);
    const errorCode = error.code === 'GOOGLE_EMAIL_UNVERIFIED'
      ? 'google_email_unverified'
      : 'google_failed';
    return oauthErrorRedirect(res, errorCode);
  }
});

router.post('/google/exchange', async (req, res) => {
  const { code } = req.body || {};
  const userId = consumeExchangeCode(code);
  if (!userId) {
    return res.status(400).json({ message: 'This Google sign-in session is invalid or has expired.' });
  }

  const user = await User.findById(userId);
  if (!user || !user.email_verified) {
    return res.status(403).json({ message: 'This account cannot be signed into.' });
  }
  if (user.is_suspended) {
    return res.status(403).json({
      code: 'ACCOUNT_SUSPENDED',
      message: 'This account has been suspended. Contact support if you believe this is a mistake.',
    });
  }

  const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
  return res.json({
    message: 'Login successful',
    token,
    user: serializeAuthUser(user),
  });
});

// Register
router.post('/register', [
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  body('phone').optional().trim(),
  body('location').optional().trim()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: errors.array()[0].msg, errors: errors.array() });
    }

    const { name, email, password, phone, location } = req.body;

    const existingUser = await User.findByEmail(email);
    if (existingUser) {
      return res.status(400).json({ message: 'Email already registered' });
    }

    const id = require('uuid').v4();
    const user = await runTransaction(async () => {
      const createdUser = await User.create({
        id, name, email, password, phone: phone || '', location: location || 'Malta', email_verified: false,
      });
      await AuditLog.record({
        actorId: createdUser.id,
        action: 'account.created',
        targetType: 'user',
        targetId: createdUser.id,
        summary: 'A new account was created',
      });
      return createdUser;
    });

    try {
      await sendVerificationEmail(user);
    } catch (error) {
      console.error('Failed to send verification email:', error);
      return res.status(503).json({
        message: 'Your account was created, but the verification email could not be sent. Please try resending it.',
        email: user.email,
        accountCreated: true,
      });
    }

    res.status(201).json({
      message: 'Account created. Check your email to verify your address before signing in.',
      email: user.email,
    });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' || error.code === '23505') {
      return res.status(400).json({ message: 'Email already registered' });
    }
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Verify an email address using the one-time link sent during registration.
router.post('/verify-email', async (req, res) => {
  const { token } = req.body;
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) {
    return res.status(400).json({ message: 'A valid verification token is required' });
  }

  const userId = await runTransaction(async () => {
    const verifiedUserId = await EmailVerification.verifyAndGetUserId(token);
    if (!verifiedUserId) return null;
    await AuditLog.record({
      actorId: verifiedUserId,
      action: 'account.email_verified',
      targetType: 'user',
      targetId: verifiedUserId,
      summary: 'An email address was verified',
    });
    return verifiedUserId;
  });

  if (!userId) {
    return res.status(400).json({ message: 'This verification link is invalid or has expired' });
  }

  res.json({ message: 'Email verified. You can now sign in.' });
});

// Resend the verification email without revealing whether an address is registered.
router.post('/resend-verification', [
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: errors.array()[0].msg, errors: errors.array() });
    }

    const user = await User.findByEmail(req.body.email);
    if (user && !user.email_verified) {
      try {
        await sendVerificationEmail(user);
      } catch (error) {
        console.error('Failed to resend verification email:', error);
        return res.status(503).json({ message: 'Email delivery is temporarily unavailable. Please try again later.' });
      }
    }

    res.json({ message: 'If this address needs verification, a new link has been sent.' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Request a password reset. Always return the same response to avoid exposing registered emails.
router.post('/forgot-password', [
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: errors.array()[0].msg });

  const genericMessage = 'If an account exists for that email, a password reset link has been sent.';
  try {
    const email = req.body.email;
    const user = await db.prepare("SELECT id, name, email, auth_provider FROM users WHERE LOWER(email)=LOWER(?)").get(email);
    if (user && (user.auth_provider || 'local') === 'local') {
      const token = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const now = Math.floor(Date.now() / 1000);
      await db.prepare('DELETE FROM password_reset_tokens WHERE user_id=?').run(user.id);
      await db.prepare('INSERT INTO password_reset_tokens(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)')
        .run(tokenHash, user.id, now + 60 * 60, now);
      try {
        await sendPasswordResetEmail(user, token);
      } catch (error) {
        // Do not leave an unused, valid reset token behind when its email was not sent.
        try {
          await db.prepare('DELETE FROM password_reset_tokens WHERE token_hash=?').run(tokenHash);
        } catch (cleanupError) {
          console.error('Failed to remove unsent password reset token:', cleanupError);
        }
        console.error('Failed to send password reset email:', error);
        return res.status(503).json({ message: 'Password reset email delivery is temporarily unavailable. Please try again later.' });
      }
    }
    return res.json({ message: genericMessage });
  } catch (error) {
    console.error('Password reset request failed:', error);
    return res.status(500).json({ message: 'Could not process your request. Please try again later.' });
  }
});

// Reset a password using a single-use, time-limited token.
router.post('/reset-password', [
  body('token').isString().matches(/^[a-f0-9]{64}$/i).withMessage('A valid reset token is required'),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ message: errors.array()[0].msg });

  try {
    const tokenHash = crypto.createHash('sha256').update(req.body.token).digest('hex');
    const now = Math.floor(Date.now() / 1000);
    const userId = await runTransaction(async () => {
      const record = await db.prepare('SELECT user_id FROM password_reset_tokens WHERE token_hash=? AND expires_at>?').get(tokenHash, now);
      if (!record) return null;
      const bcrypt = require('bcryptjs');
      const passwordHash = await bcrypt.hash(req.body.password, 10);
      await db.prepare('UPDATE users SET password=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND COALESCE(auth_provider,\'local\')=\'local\'').run(passwordHash, record.user_id);
      await db.prepare('DELETE FROM password_reset_tokens WHERE user_id=?').run(record.user_id);
      return record.user_id;
    });
    if (!userId) return res.status(400).json({ message: 'This password reset link is invalid or has expired. Please request a new one.' });
    return res.json({ message: 'Your password has been updated. You can now sign in.' });
  } catch (error) {
    console.error('Password reset failed:', error);
    return res.status(500).json({ message: 'Could not reset your password. Please try again.' });
  }
});

// Login
router.post('/login', [
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('password').notEmpty().withMessage('Password is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ message: errors.array()[0].msg, errors: errors.array() });
    }

    const { email, password } = req.body;
    const user = await User.findByEmailAsync(email);

    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const isValid = User.verifyPassword(password, user.password);
    if (!isValid) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    if (user.is_suspended) {
      return res.status(403).json({
        code: 'ACCOUNT_SUSPENDED',
        message: 'This account has been suspended. Contact support if you believe this is a mistake.',
      });
    }

    if (!user.email_verified) {
      return res.status(403).json({
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Verify your email address before signing in.',
      });
    }

    const token = jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });

    res.json({
      message: 'Login successful',
      token,
      user: serializeAuthUser(user),
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get current user
router.get('/me', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findByIdAsync(decoded.userId);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    if (user.is_suspended) {
      return res.status(403).json({
        code: 'ACCOUNT_SUSPENDED',
        message: 'This account has been suspended. Contact support if you believe this is a mistake.',
      });
    }
    if (!user.email_verified) {
      return res.status(403).json({ message: 'Verify your email address before signing in.' });
    }

    res.json({ user });
  } catch (error) {
    res.status(401).json({ message: 'Invalid or expired token' });
  }
});

module.exports = router;