const express = require('express');
const { query, queryOne } = require('../db');
const { requireAuth, clearAuthCookie } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.get('/', wrap(async (req, res) => {
  const userId = req.user.id;

  const [user, subjectCount, statusRows, overdue, upcomingTasks, recentSubjects, catalogue] =
    await Promise.all([
      queryOne(
        'SELECT id, full_name, email, education_level, created_at FROM users WHERE id = $1',
        [userId]
      ),
      queryOne('SELECT COUNT(*)::int AS count FROM subjects WHERE user_id = $1', [userId]),
      query(
        'SELECT status, COUNT(*)::int AS count FROM study_tasks WHERE user_id = $1 GROUP BY status',
        [userId]
      ),
      queryOne(
        `SELECT COUNT(*)::int AS count FROM study_tasks
         WHERE user_id = $1 AND status <> 'completed'
           AND due_date IS NOT NULL AND due_date < CURRENT_DATE`,
        [userId]
      ),
      query(
        `SELECT t.id, t.subject_id, s.subject_name, t.title, t.description,
                to_char(t.due_date, 'YYYY-MM-DD') AS due_date, t.status
         FROM study_tasks t
         LEFT JOIN subjects s ON s.id = t.subject_id
         WHERE t.user_id = $1 AND t.status <> 'completed'
         ORDER BY t.due_date ASC NULLS LAST, t.created_at DESC
         LIMIT 5`,
        [userId]
      ),
      query(
        `SELECT id, subject_name, created_at FROM subjects
         WHERE user_id = $1 ORDER BY created_at DESC LIMIT 5`,
        [userId]
      ),
      queryOne(
        `SELECT (SELECT COUNT(*)::int FROM resources) AS resources,
                (SELECT COUNT(*)::int FROM colleges)  AS colleges,
                (SELECT COUNT(*)::int FROM careers)   AS careers`
      ),
    ]);

  if (!user) {
    clearAuthCookie(res);
    return res.status(401).json({ success: false, message: 'User no longer exists' });
  }

  const tasksByStatus = {};
  let totalTasks = 0;
  for (const row of statusRows) {
    tasksByStatus[row.status] = row.count;
    totalTasks += row.count;
  }

  res.json({
    success: true,
    data: {
      user,
      stats: {
        total_subjects: subjectCount.count,
        total_tasks: totalTasks,
        completed_tasks: tasksByStatus.completed || 0,
        overdue_tasks: overdue.count,
        tasks_by_status: tasksByStatus,
      },
      upcoming_tasks: upcomingTasks,
      recent_subjects: recentSubjects,
      catalogue,
    },
  });
}));

module.exports = router;
