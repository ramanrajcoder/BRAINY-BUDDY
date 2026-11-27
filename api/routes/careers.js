const express = require('express');
const { query } = require('../db');

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Shared catalogue data. Public, read-only.
// Optional filter: ?q=
router.get('/', wrap(async (req, res) => {
  const params = [];
  let where = '';

  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  if (q) {
    params.push(`%${q}%`);
    where = 'WHERE career_name ILIKE $1 OR description ILIKE $1';
  }

  const careers = await query(
    `SELECT id, career_name, description, required_skills, roadmap, created_at
     FROM careers
     ${where}
     ORDER BY career_name ASC`,
    params
  );
  res.json({ success: true, data: { careers } });
}));

module.exports = router;
