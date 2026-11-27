const express = require('express');
const { query, queryOne } = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Must match the CHECK constraint on study_tasks.status in database/schema.sql.
const ALLOWED_STATUSES = ['pending', 'in_progress', 'completed'];
const DEFAULT_STATUS = 'pending';

// due_date is returned as a plain 'YYYY-MM-DD' string so time zones can never shift the day.
const TASK_COLUMNS =
  "id, user_id, subject_id, title, description, to_char(due_date, 'YYYY-MM-DD') AS due_date, status, created_at";

function isRealDate(str) {
  if (!DATE_RE.test(str)) return false;
  const d = new Date(`${str}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === str;
}

function fail(res, status, message) {
  return res.status(status).json({ success: false, message });
}

/**
 * Validates the fields present in body. Returns { error } or { values }
 * where values only contains keys that were provided.
 */
function validateTaskBody(body, { requireTitle }) {
  const b = body || {};
  const values = {};

  if (b.title !== undefined || requireTitle) {
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    if (title.length < 1 || title.length > 200) {
      return { error: 'title is required (max 200 characters)' };
    }
    values.title = title;
  }

  if (b.description !== undefined) {
    if (b.description === null || b.description === '') {
      values.description = null;
    } else if (typeof b.description === 'string' && b.description.length <= 2000) {
      values.description = b.description.trim();
    } else {
      return { error: 'description must be a string (max 2000 characters)' };
    }
  }

  if (b.due_date !== undefined) {
    if (b.due_date === null || b.due_date === '') {
      values.due_date = null;
    } else if (typeof b.due_date === 'string' && isRealDate(b.due_date)) {
      values.due_date = b.due_date;
    } else {
      return { error: 'due_date must be a valid date (YYYY-MM-DD)' };
    }
  }

  if (b.status !== undefined) {
    if (!ALLOWED_STATUSES.includes(b.status)) {
      return { error: `status must be one of: ${ALLOWED_STATUSES.join(', ')}` };
    }
    values.status = b.status;
  }

  if (b.subject_id !== undefined) {
    if (b.subject_id === null || b.subject_id === '') {
      values.subject_id = null;
    } else if (typeof b.subject_id === 'string' && UUID_RE.test(b.subject_id)) {
      values.subject_id = b.subject_id;
    } else {
      return { error: 'subject_id must be a valid UUID or null' };
    }
  }

  return { values };
}

async function subjectBelongsToUser(subjectId, userId) {
  const row = await queryOne('SELECT id FROM subjects WHERE id = $1 AND user_id = $2', [subjectId, userId]);
  return !!row;
}

router.get('/', wrap(async (req, res) => {
  const params = [req.user.id];
  let where = 't.user_id = $1';

  if (req.query.status !== undefined) {
    if (!ALLOWED_STATUSES.includes(req.query.status)) {
      return fail(res, 400, `status must be one of: ${ALLOWED_STATUSES.join(', ')}`);
    }
    params.push(req.query.status);
    where += ` AND t.status = $${params.length}`;
  }

  if (req.query.subject_id !== undefined) {
    if (!UUID_RE.test(String(req.query.subject_id))) return fail(res, 400, 'Invalid subject_id');
    params.push(req.query.subject_id);
    where += ` AND t.subject_id = $${params.length}`;
  }

  const tasks = await query(
    `SELECT t.id, t.user_id, t.subject_id, s.subject_name, t.title, t.description,
            to_char(t.due_date, 'YYYY-MM-DD') AS due_date, t.status, t.created_at
     FROM study_tasks t
     LEFT JOIN subjects s ON s.id = t.subject_id
     WHERE ${where}
     ORDER BY t.due_date ASC NULLS LAST, t.created_at DESC`,
    params
  );
  res.json({ success: true, data: { tasks } });
}));

router.post('/', wrap(async (req, res) => {
  const { error, values } = validateTaskBody(req.body, { requireTitle: true });
  if (error) return fail(res, 400, error);

  if (values.subject_id && !(await subjectBelongsToUser(values.subject_id, req.user.id))) {
    return fail(res, 404, 'Subject not found');
  }

  const task = await queryOne(
    `INSERT INTO study_tasks (user_id, subject_id, title, description, due_date, status)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${TASK_COLUMNS}`,
    [
      req.user.id,
      values.subject_id || null,
      values.title,
      values.description || null,
      values.due_date || null,
      values.status || DEFAULT_STATUS,
    ]
  );
  res.status(201).json({ success: true, data: { task } });
}));

router.put('/:id', wrap(async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return fail(res, 400, 'Invalid task id');

  const { error, values } = validateTaskBody(req.body, { requireTitle: false });
  if (error) return fail(res, 400, error);

  const keys = Object.keys(values);
  if (keys.length === 0) return fail(res, 400, 'No valid fields provided to update');

  if (values.subject_id && !(await subjectBelongsToUser(values.subject_id, req.user.id))) {
    return fail(res, 404, 'Subject not found');
  }

  // keys come from the fixed whitelist in validateTaskBody, never from user input directly
  const params = [];
  const sets = keys.map((key) => {
    params.push(values[key]);
    return `${key} = $${params.length}`;
  });
  params.push(req.params.id, req.user.id);

  const task = await queryOne(
    `UPDATE study_tasks SET ${sets.join(', ')}
     WHERE id = $${params.length - 1} AND user_id = $${params.length}
     RETURNING ${TASK_COLUMNS}`,
    params
  );
  if (!task) return fail(res, 404, 'Task not found');
  res.json({ success: true, data: { task } });
}));

router.delete('/:id', wrap(async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return fail(res, 400, 'Invalid task id');

  const deleted = await queryOne(
    'DELETE FROM study_tasks WHERE id = $1 AND user_id = $2 RETURNING id',
    [req.params.id, req.user.id]
  );
  if (!deleted) return fail(res, 404, 'Task not found');
  res.json({ success: true, data: { id: deleted.id } });
}));

module.exports = router;
