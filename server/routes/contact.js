const express = require('express');
const { sendContactEmail } = require('../services/email');

const router = express.Router();
const recentSubmissions = new Map();
const TOPICS = new Set(['general', 'technical', 'business', 'feedback', 'safety']);

const cleanText = (value, maxLength) => String(value || '').trim().slice(0, maxLength);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post('/', async (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const recent = recentSubmissions.get(ip) || [];
  const allowed = recent.filter((time) => now - time < 15 * 60 * 1000);
  if (allowed.length >= 5) {
    return res.status(429).json({ message: 'Too many messages. Please try again later.' });
  }

  const name = cleanText(req.body?.name, 100);
  const email = cleanText(req.body?.email, 254).toLowerCase();
  const requestedTopic = cleanText(req.body?.topic, 30).toLowerCase();
  const topic = TOPICS.has(requestedTopic) ? requestedTopic : 'general';
  const message = cleanText(req.body?.message, 5000);
  const website = cleanText(req.body?.website, 200);

  // Honeypot field: bots fill this hidden input; respond as if accepted.
  if (website) return res.json({ message: 'Your message has been received.' });

  // Return a precise validation message so a user can correct the right field.
  if (!name) {
    return res.status(400).json({ message: 'Please enter your name.', field: 'name' });
  }
  if (!emailPattern.test(email)) {
    return res.status(400).json({ message: 'Please enter a valid email address.', field: 'email' });
  }
  if (message.length < 10) {
    return res.status(400).json({ message: 'Please write at least 10 characters in your message.', field: 'message' });
  }

  recentSubmissions.set(ip, [...allowed, now]);
  if (recentSubmissions.size > 2000) {
    for (const [key, timestamps] of recentSubmissions) {
      if (!timestamps.some((time) => now - time < 15 * 60 * 1000)) recentSubmissions.delete(key);
    }
  }

  try {
    await sendContactEmail({ name, email, topic, message });
    return res.json({ message: 'Your message has been sent to the SUQ team.' });
  } catch (error) {
    console.error('Contact message delivery failed:', error.message);
    return res.status(503).json({
      message: 'We could not send your message right now. Please email suqsupport@gmail.com directly.',
    });
  }
});

module.exports = router;
