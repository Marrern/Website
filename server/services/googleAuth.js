const crypto = require('crypto');

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const EXCHANGE_CODE_TTL_MS = 60 * 1000;

const exchangeCodes = new Map();

const pruneExpiredCodes = () => {
  const now = Date.now();
  for (const [code, entry] of exchangeCodes.entries()) {
    if (entry.expiresAt <= now) {
      exchangeCodes.delete(code);
    }
  }
};

const isGoogleAuthConfigured = () => Boolean(
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
);

const getClientBaseUrl = () => (
  process.env.CLIENT_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173'
);

const getGoogleRedirectUri = () => (
  process.env.GOOGLE_REDIRECT_URI
  || new URL('/api/auth/google/callback', getClientBaseUrl()).toString()
);

const buildGoogleAuthUrl = (state) => {
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID);
  url.searchParams.set('redirect_uri', getGoogleRedirectUri());
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', state);
  url.searchParams.set('prompt', 'select_account');
  return url.toString();
};

const exchangeGoogleCode = async (code) => {
  if (!isGoogleAuthConfigured()) {
    throw Object.assign(new Error('Google sign-in is not configured.'), { code: 'GOOGLE_NOT_CONFIGURED' });
  }

  const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: getGoogleRedirectUri(),
      grant_type: 'authorization_code',
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!tokenResponse.ok) {
    throw Object.assign(new Error('Failed to exchange Google authorization code.'), { code: 'GOOGLE_EXCHANGE_FAILED' });
  }

  const tokenData = await tokenResponse.json();
  if (!tokenData.access_token) {
    throw Object.assign(new Error('Missing Google access token.'), { code: 'GOOGLE_EXCHANGE_FAILED' });
  }

  const profileResponse = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
    signal: AbortSignal.timeout(10000),
  });

  if (!profileResponse.ok) {
    throw Object.assign(new Error('Failed to load Google profile.'), { code: 'GOOGLE_PROFILE_FAILED' });
  }

  const profile = await profileResponse.json();
  if (!profile.sub || !profile.email || profile.email_verified !== true) {
    throw Object.assign(new Error('Google account email is not verified.'), { code: 'GOOGLE_EMAIL_UNVERIFIED' });
  }

  return {
    googleId: String(profile.sub),
    email: String(profile.email).trim().toLowerCase(),
    name: typeof profile.name === 'string' ? profile.name.trim() : '',
    avatar: typeof profile.picture === 'string' ? profile.picture : null,
  };
};

const createExchangeCode = (userId) => {
  pruneExpiredCodes();
  const code = crypto.randomBytes(24).toString('hex');
  exchangeCodes.set(code, { userId, expiresAt: Date.now() + EXCHANGE_CODE_TTL_MS });
  return code;
};

const consumeExchangeCode = (code) => {
  pruneExpiredCodes();
  if (typeof code !== 'string' || !code) return null;
  const entry = exchangeCodes.get(code);
  if (!entry) return null;
  exchangeCodes.delete(code);
  return entry.expiresAt > Date.now() ? entry.userId : null;
};

module.exports = {
  isGoogleAuthConfigured,
  getClientBaseUrl,
  getGoogleRedirectUri,
  buildGoogleAuthUrl,
  exchangeGoogleCode,
  createExchangeCode,
  consumeExchangeCode,
};
