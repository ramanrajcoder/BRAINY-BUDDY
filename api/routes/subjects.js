const express = require('express');
const { query, queryOne } = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(res, status, message) {
  return res.status(status).json({ success: false, message });
}

function parseName(body) {
  const name = body && typeof body.subject_name === 'string' ? body.subject_name.trim() : '';
  return name.length >= 1 && name.length <= 100 ? name : null;
}

router.get('/', wrap(async (req, res) => {
  const subjects = await query(
    `SELECT id, user_id, subject_name, created_at
     FROM subjects WHERE user_id = $1 ORDER BY created_at DESC`,
    [req.user.id]
  );
  res.json({ success: true, data: { subjects } });
}));

router.post('/', wrap(async (req, res) => {
  const name = parseName(req.body);
  if (!name) return fail(res, 400, 'subject_name is required (max 100 characters)');

  try {
    const subject = await queryOne(
      `INSERT INTO subjects (user_id, subject_name) VALUES ($1, $2)
       RETURNING id, user_id, subject_name, created_at`,
      [req.user.id, name]
    );
    res.status(201).json({ success: true, data: { subject } });
  } catch (err) {
    if (err.code === '23505') return fail(res, 409, 'You already have a subject with that name');
    throw err;
  }
}));

router.put('/:id', wrap(async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return fail(res, 400, 'Invalid subject id');
  const name = parseName(req.body);
  if (!name) return fail(res, 400, 'subject_name is required (max 100 characters)');

  try {
    const subject = await queryOne(
      `UPDATE subjects SET subject_name = $1 WHERE id = $2 AND user_id = $3
       RETURNING id, user_id, subject_name, created_at`,
      [name, req.params.id, req.user.id]
    );
    if (!subject) return fail(res, 404, 'Subject not found');
    res.json({ success: true, data: { subject } });
  } catch (err) {
    if (err.code === '23505') return fail(res, 409, 'You already have a subject with that name');
    throw err;
  }
}));

// Tasks that used this subject are kept; their subject_id becomes NULL (ON DELETE SET NULL).
router.delete('/:id', wrap(async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return fail(res, 400, 'Invalid subject id');

  const deleted = await queryOne(
    'DELETE FROM subjects WHERE id = $1 AND user_id = $2 RETURNING id',
    [req.params.id, req.user.id]
  );
  if (!deleted) return fail(res, 404, 'Subject not found');
  res.json({ success: true, data: { id: deleted.id } });
}));

module.exports = router;
