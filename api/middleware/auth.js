const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'token';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET is missing or shorter than 32 characters');
  }
  return secret;
}

// Same-origin deployment (frontend + API on one Vercel domain):
// sameSite 'lax' is sufficient; 'secure' is on in production (HTTPS).
function baseCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' || !!process.env.VERCEL,
    sameSite: 'lax',
    path: '/',
  };
}

function setAuthCookie(res, userId) {
  const token = jwt.sign({ sub: userId }, getSecret(), { algorithm: 'HS256', expiresIn: '7d' });
  res.cookie(COOKIE_NAME, token, { ...baseCookieOptions(), maxAge: MAX_AGE_MS });
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, baseCookieOptions());
}

function requireAuth(req, res, next) {
  const secret = getSecret();
  const token = req.cookies && req.cookies[COOKIE_NAME];

  if (!token) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }

  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
    req.user = { id: payload.sub };
    return next();
  } catch (err) {
    clearAuthCookie(res);
    return res.status(401).json({ success: false, message: 'Invalid or expired session' });
  }
}

module.exports = { requireAuth, setAuthCookie, clearAuthCookie };
