const express = require('express');
const bcrypt = require('bcryptjs');
const { query, queryOne } = require('../db');
const { requireAuth, setAuthCookie, clearAuthCookie } = require('../middleware/auth');

const router = express.Router();

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Used to keep login timing similar when the email does not exist
const DUMMY_HASH = bcrypt.hashSync('brainy-buddy-dummy-password', 10);

const PUBLIC_USER_COLUMNS = 'id, full_name, email, education_level, created_at';

function fail(res, status, message) {
  return res.status(status).json({ success: false, message });
}

router.post('/register', wrap(async (req, res) => {
  const body = req.body || {};
  const full_name = typeof body.full_name === 'string' ? body.full_name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const education_level = typeof body.education_level === 'string' ? body.education_level.trim() : '';

  if (full_name.length < 2 || full_name.length > 100) {
    return fail(res, 400, 'full_name must be 2-100 characters');
  }
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return fail(res, 400, 'A valid email is required');
  }
  if (password.length < 8 || Buffer.byteLength(password) > 72) {
    return fail(res, 400, 'password must be 8-72 characters');
  }
  if (!education_level || education_level.length > 100) {
    return fail(res, 400, 'education_level is required (max 100 characters)');
  }

  const existing = await queryOne('SELECT id FROM users WHERE email = $1', [email]);
  if (existing) return fail(res, 409, 'Email is already registered');

  const password_hash = await bcrypt.hash(password, 10);

  let user;
  try {
    user = await queryOne(
      `INSERT INTO users (full_name, email, password_hash, education_level)
       VALUES ($1, $2, $3, $4)
       RETURNING ${PUBLIC_USER_COLUMNS}`,
      [full_name, email, password_hash, education_level]
    );
  } catch (err) {
    if (err.code === '23505') return fail(res, 409, 'Email is already registered');
    throw err;
  }

  setAuthCookie(res, user.id);
  return res.status(201).json({ success: true, data: { user } });
}));

router.post('/login', wrap(async (req, res) => {
  const body = req.body || {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!email || !password) return fail(res, 400, 'email and password are required');

  const row = await queryOne(
    `SELECT ${PUBLIC_USER_COLUMNS}, password_hash FROM users WHERE email = $1`,
    [email]
  );

  const valid = await bcrypt.compare(password, row ? row.password_hash : DUMMY_HASH);
  if (!row || !valid) return fail(res, 401, 'Invalid email or password');

  const { password_hash, ...user } = row;
  setAuthCookie(res, user.id);
  return res.json({ success: true, data: { user } });
}));

router.post('/logout', (req, res) => {
  clearAuthCookie(res);
  res.json({ success: true, data: { message: 'Logged out' } });
});

router.get('/me', requireAuth, wrap(async (req, res) => {
  const user = await queryOne(
    `SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE id = $1`,
    [req.user.id]
  );
  if (!user) {
    clearAuthCookie(res);
    return fail(res, 401, 'User no longer exists');
  }
  return res.json({ success: true, data: { user } });
}));

module.exports = router;
