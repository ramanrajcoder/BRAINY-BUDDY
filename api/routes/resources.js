const express = require('express');
const { query } = require('../db');

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Shared catalogue data. Public, read-only.
// Optional filters: ?category=  ?subject=  ?q=
router.get('/', wrap(async (req, res) => {
  const params = [];
  const where = [];
  const str = (v) => (typeof v === 'string' ? v.trim().slice(0, 100) : '');

  const category = str(req.query.category);
  if (category) {
    params.push(category);
    where.push(`LOWER(category) = LOWER($${params.length})`);
  }

  const subject = str(req.query.subject);
  if (subject) {
    params.push(subject);
    where.push(`LOWER(subject) = LOWER($${params.length})`);
  }

  const q = str(req.query.q);
  if (q) {
    params.push(`%${q}%`);
    where.push(`(title ILIKE $${params.length} OR description ILIKE $${params.length})`);
  }

  const resources = await query(
    `SELECT id, title, description, category, subject, resource_url, created_at
     FROM resources
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY created_at DESC`,
    params
  );
  res.json({ success: true, data: { resources } });
}));

module.exports = router;
