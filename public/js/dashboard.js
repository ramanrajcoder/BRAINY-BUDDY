/* Brainy Buddy – dashboard (GET /api/dashboard) */
(function () {
  const $ = id => document.getElementById(id);
  const esc = BB.esc;

  function taskList(tasks) {
    if (!tasks.length) {
      return '<div class="empty">No pending tasks. <a href="planner.html">Add one in the Study Planner</a></div>';
    }
    const today = BB.todayStr();
    return '<ul class="list">' + tasks.map(t => {
      const overdue = t.due_date && t.due_date < today;
      const pill = t.due_date
        ? '<span class="pill ' + (overdue ? 'err' : 'warn') + '">' + (overdue ? 'Overdue · ' : '') + esc(BB.formatDate(t.due_date)) + '</span>'
        : '';
      return '<li><span>' + esc(t.title) + (t.subject_name ? '<small>' + esc(t.subject_name) + '</small>' : '') + '</span>' + pill + '</li>';
    }).join('') + '</ul>';
  }

  function subjectList(subjects) {
    if (!subjects.length) {
      return '<div class="empty">No subjects yet. <a href="planner.html">Add your first subject</a></div>';
    }
    return '<ul class="list">' + subjects.map(s => '<li><span>' + esc(s.subject_name) + '</span></li>').join('') + '</ul>';
  }

  function render(d) {
    const s = d.stats;
    const pending = s.total_tasks - s.completed_tasks;
    const progress = s.total_tasks ? Math.round((s.completed_tasks / s.total_tasks) * 100) : 0;

    $('stats').innerHTML =
      '<div class="card stat"><div class="ring" style="--p:' + progress + '" role="img" aria-label="Study progress ' + progress + ' percent"><span>' + progress + '%</span></div>' +
      '<div><div class="lbl">Study progress</div><p style="margin:2px 0 0;font-size:.85rem">' +
      (s.total_tasks ? s.completed_tasks + ' of ' + s.total_tasks + (s.total_tasks === 1 ? ' task' : ' tasks') + ' completed' : 'Add a task to start tracking') + '</p></div></div>' +
      '<div class="card stat"><div><div class="num" id="pendingNum">' + pending + '</div><div class="lbl">Pending tasks</div></div></div>' +
      '<div class="card stat"><div><div class="num" id="completedNum">' + s.completed_tasks + '</div><div class="lbl">Completed tasks</div></div></div>' +
      '<div class="card stat"><div><div class="num" id="overdueNum">' + s.overdue_tasks + '</div><div class="lbl">Overdue tasks</div></div></div>';

    $('upcoming').innerHTML = taskList(d.upcoming_tasks);
    $('subjects').innerHTML = subjectList(d.recent_subjects);

    const c = d.catalogue || {};
    if (c.resources) $('qResources').textContent = c.resources + ' study resources';
    if (c.colleges) $('qColleges').textContent = c.colleges + ' colleges to compare';
    if (c.careers) $('qCareers').textContent = c.careers + ' career roadmaps';
  }

  function renderLoading() {
    $('stats').innerHTML = '<div class="skeleton" style="height:124px"></div>'.repeat(4);
    $('upcoming').innerHTML = $('subjects').innerHTML = '<div class="skeleton" style="height:120px"></div>';
  }

  function renderError(msg) {
    $('stats').innerHTML = '<div class="err-box" style="grid-column:1/-1" role="alert"><span>' + esc(msg) + '</span><button class="btn btn-ghost" id="retry" type="button">Try again</button></div>';
    $('upcoming').innerHTML = $('subjects').innerHTML = '';
    $('retry').addEventListener('click', load);
  }

  async function load() {
    renderLoading();
    const r = await BB.api('/api/dashboard');
    if (r.status === 401) { window.location.replace(BB.PAGES.login); return; }
    if (!r.ok) { renderError(r.message); return; }
    render(r.data);
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const user = await BB.initApp('dashboard'); // protects the page, redirects to login when signed out
    if (!user) return;
    $('welcomeName').textContent = BB.userName(user) || 'Student';
    load();
  });
})();
