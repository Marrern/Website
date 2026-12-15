const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const EmailVerification = require('../models/EmailVerification');
const AuditLog = require('../models/AuditLog');
const db = require('../config/database');
const { sendVerificationEmail } = require('../services/email');
const { JWT_SECRET } = require('../middleware/auth');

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
      return res.status(400).json({ errors: errors.array() });
    }

    const { name, email, password, phone, location } = req.body;

    const existingUser = User.findByEmail(email);
    if (existingUser) {
      return res.status(400).json({ message: 'Email already registered' });
    }

    const id = require('uuid').v4();
    const user = db.transaction(() => {
      const createdUser = User.create({
        id, name, email, password, phone: phone || '', location: location || 'Malta', email_verified: false,
      });
      AuditLog.record({
        actorId: createdUser.id,
        action: 'account.created',
        targetType: 'user',
        targetId: createdUser.id,
        summary: 'A new account was created',
      });
      return createdUser;
    })();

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
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Verify an email address using the one-time link sent during registration.
router.post('/verify-email', (req, res) => {
  const { token } = req.body;
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) {
    return res.status(400).json({ message: 'A valid verification token is required' });
  }

  const userId = db.transaction(() => {
    const verifiedUserId = EmailVerification.verifyAndGetUserId(token);
    if (!verifiedUserId) return null;
    AuditLog.record({
      actorId: verifiedUserId,
      action: 'account.email_verified',
      targetType: 'user',
      targetId: verifiedUserId,
      summary: 'An email address was verified',
    });
    return verifiedUserId;
  })();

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
      return res.status(400).json({ errors: errors.array() });
    }

    const user = User.findByEmail(req.body.email);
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

// Login
router.post('/login', [
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('password').notEmpty().withMessage('Password is required')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { email, password } = req.body;
    const user = User.findByEmail(email);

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
      user: {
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
        is_admin: Boolean(user.is_admin),
        is_owner: Boolean(user.is_owner),
        created_at: user.created_at,
      }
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
    const user = User.findById(decoded.userId);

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