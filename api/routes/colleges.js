const express = require('express');
const { query } = require('../db');

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Shared catalogue data. Public, read-only.
// Optional filters: ?course=  ?location=  ?q=
router.get('/', wrap(async (req, res) => {
  const params = [];
  const where = [];
  const str = (v) => (typeof v === 'string' ? v.trim().slice(0, 100) : '');

  const course = str(req.query.course);
  if (course) {
    params.push(`%${course}%`);
    where.push(`course ILIKE $${params.length}`);
  }

  const location = str(req.query.location);
  if (location) {
    params.push(`%${location}%`);
    where.push(`location ILIKE $${params.length}`);
  }

  const q = str(req.query.q);
  if (q) {
    params.push(`%${q}%`);
    where.push(`(college_name ILIKE $${params.length} OR description ILIKE $${params.length})`);
  }

  const colleges = await query(
    `SELECT id, college_name, location, course, eligibility, website, description, created_at
     FROM colleges
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY college_name ASC`,
    params
  );
  res.json({ success: true, data: { colleges } });
}));

module.exports = router;
