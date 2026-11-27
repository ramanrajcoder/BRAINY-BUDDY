/* Brainy Buddy - Study Planner
   APIs: GET/POST/DELETE /api/subjects, GET/POST/PUT/DELETE /api/tasks */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var el = BB.el;

  var STATUSES = [
    { key: 'pending', label: 'Pending' },
    { key: 'in_progress', label: 'In progress' },
    { key: 'completed', label: 'Completed' }
  ];
  var state = { subjects: [], tasks: [], statusFilter: 'all', subject: '', q: '', editingId: null };
  var dlg;

  function statusLabel(k) { return (STATUSES.filter(function (s) { return s.key === k; })[0] || {}).label || k; }
  function sameId(a, b) { return a !== null && a !== undefined && String(a) === String(b); }

  async function loadSubjects() { state.subjects = (await BB.call('/api/subjects')).subjects || []; }
  async function loadTasks() { state.tasks = (await BB.call('/api/tasks')).tasks || []; }

  /* ---------- rendering ---------- */
  function filteredTasks() {
    var q = state.q.trim().toLowerCase();
    return state.tasks.filter(function (t) {
      if (state.subject && !sameId(t.subject_id, state.subject)) return false;
      if (!q) return true;
      return [t.title, t.description, t.subject_name].join(' ').toLowerCase().indexOf(q) !== -1;
    });
  }

  function renderStats() {
    var box = $('#stats');
    box.textContent = '';
    var counts = { all: state.tasks.length, pending: 0, in_progress: 0, completed: 0 };
    state.tasks.forEach(function (t) { if (counts[t.status] !== undefined) counts[t.status]++; });
    [['all', 'All tasks'], ['pending', 'Pending'], ['in_progress', 'In progress'], ['completed', 'Completed']].forEach(function (p) {
      var b = el('button', 'bb-stat' + (state.statusFilter === p[0] ? ' active' : ''));
      b.type = 'button';
      b.appendChild(el('strong', '', String(counts[p[0]])));
      b.appendChild(el('span', '', p[1]));
      b.addEventListener('click', function () { state.statusFilter = p[0]; renderStats(); renderBoard(); });
      box.appendChild(b);
    });
  }

  function renderSubjectControls() {
    var sel = $('#subjectFilter');
    sel.textContent = '';
    var all = el('option', '', 'All subjects'); all.value = '';
    sel.appendChild(all);
    state.subjects.forEach(function (s) { var o = el('option', '', s.subject_name); o.value = s.id; sel.appendChild(o); });
    sel.value = state.subject;

    var chips = $('#subjectChips');
    chips.textContent = '';
    if (!state.subjects.length) chips.appendChild(el('span', 'bb-result-count', 'No subjects yet. Add your first subject above.'));
    state.subjects.forEach(function (s) {
      var chip = el('span', 'bb-tag', s.subject_name + ' ');
      var x = el('button', 'bb-chip-x', '×');
      x.type = 'button';
      x.setAttribute('aria-label', 'Delete subject ' + s.subject_name);
      x.addEventListener('click', function () { removeSubject(s); });
      chip.appendChild(x);
      chips.appendChild(chip);
    });
  }

  function taskCard(t) {
    var done = t.status === 'completed';
    var card = el('article', 'bb-card bb-task' + (done ? ' completed' : ''));
    var top = el('div', 'bb-task-top');
    top.appendChild(el('h3', '', t.title));
    top.appendChild(el('span', 'bb-badge bb-badge-' + t.status, statusLabel(t.status)));
    card.appendChild(top);
    if (t.description) card.appendChild(el('p', '', t.description));

    var tags = el('div', 'bb-tags');
    if (t.subject_name) tags.appendChild(el('span', 'bb-tag', t.subject_name));
    if (t.due_date) {
      tags.appendChild(el('span', 'bb-tag bb-tag-grey', 'Due ' + BB.formatDate(t.due_date)));
      if (!done && t.due_date < BB.todayStr()) tags.appendChild(el('span', 'bb-badge bb-badge-overdue', 'Overdue'));
    }
    card.appendChild(tags);

    var actions = el('div', 'bb-card-actions');
    var doneBtn = el('button', 'bb-btn bb-btn-ghost bb-btn-sm', done ? 'Reopen' : 'Complete');
    doneBtn.type = 'button';
    doneBtn.addEventListener('click', function () { changeStatus(t, done ? 'pending' : 'completed', doneBtn); });
    var sel = el('select', 'bb-select');
    sel.setAttribute('aria-label', 'Change status');
    STATUSES.forEach(function (s) { var o = el('option', '', s.label); o.value = s.key; sel.appendChild(o); });
    sel.value = t.status;
    sel.addEventListener('change', function () { changeStatus(t, sel.value, sel); });
    var edit = el('button', 'bb-btn bb-btn-ghost bb-btn-sm', 'Edit');
    edit.type = 'button';
    edit.addEventListener('click', function () { openDialog(t); });
    var del = el('button', 'bb-btn bb-btn-danger bb-btn-sm', 'Delete');
    del.type = 'button';
    del.addEventListener('click', function () { removeTask(t, del); });
    [doneBtn, sel, edit, del].forEach(function (n) { actions.appendChild(n); });
    card.appendChild(actions);
    return card;
  }

  function renderBoard() {
    var area = $('#boardArea');
    area.textContent = '';
    if (!state.tasks.length) {
      return BB.showEmpty(area, 'No tasks yet', state.subjects.length ? 'Click "Add Task" to create your first task.' : 'Add a subject first, then create your first task.');
    }
    var list = filteredTasks();
    if (!list.length) return BB.showEmpty(area, 'No matching tasks', 'Try a different search or subject.');
    var board = el('div', 'bb-board');
    STATUSES.forEach(function (s) {
      if (state.statusFilter !== 'all' && state.statusFilter !== s.key) return;
      var items = list.filter(function (t) { return t.status === s.key; });
      var col = el('section', 'bb-column');
      var head = el('div', 'bb-column-head');
      head.appendChild(el('span', '', s.label));
      head.appendChild(el('small', '', String(items.length)));
      col.appendChild(head);
      if (!items.length) col.appendChild(el('p', 'bb-result-count', 'Nothing here.'));
      items.forEach(function (t) { col.appendChild(taskCard(t)); });
      board.appendChild(col);
    });
    if (state.statusFilter !== 'all') board.style.gridTemplateColumns = '1fr';
    area.appendChild(board);
  }

  function renderAll() { renderStats(); renderSubjectControls(); renderBoard(); }

  /* ---------- task actions ---------- */
  async function changeStatus(t, status, control) {
    control.disabled = true;
    try {
      await BB.call('/api/tasks/' + encodeURIComponent(t.id), { method: 'PUT', body: { status: status } });
      await loadTasks();
      renderAll();
      BB.toast(status === 'completed' ? 'Task completed' : 'Task updated');
    } catch (e) { BB.toast(e.message, true); control.disabled = false; renderAll(); }
  }

  async function removeTask(t, btn) {
    if (!window.confirm('Delete "' + t.title + '"? This cannot be undone.')) return;
    btn.disabled = true;
    try {
      await BB.call('/api/tasks/' + encodeURIComponent(t.id), { method: 'DELETE' });
      await loadTasks();
      renderAll();
      BB.toast('Task deleted');
    } catch (e) { BB.toast(e.message, true); btn.disabled = false; }
  }

  async function removeSubject(s) {
    if (!window.confirm('Delete subject "' + s.subject_name + '"? Its tasks are kept but will have no subject.')) return;
    try {
      await BB.call('/api/subjects/' + encodeURIComponent(s.id), { method: 'DELETE' });
      if (sameId(state.subject, s.id)) state.subject = '';
      await Promise.all([loadSubjects(), loadTasks()]);
      renderAll();
      BB.toast('Subject deleted');
    } catch (e) { BB.toast(e.message, true); }
  }

  /* ---------- dialog ---------- */
  function openDialog(task) {
    state.editingId = task ? task.id : null;
    $('#dialogTitle').textContent = task ? 'Edit Task' : 'Add Task';
    $('#formError').hidden = true;
    $('#eTitle').textContent = ''; $('#eSubject').textContent = '';
    var sel = $('#fSubject');
    sel.textContent = '';
    var ph = el('option', '', state.subjects.length ? 'Select a subject' : 'Add a subject first');
    ph.value = '';
    sel.appendChild(ph);
    state.subjects.forEach(function (s) { var o = el('option', '', s.subject_name); o.value = s.id; sel.appendChild(o); });
    $('#fTitle').value = task ? task.title : '';
    $('#fDesc').value = task ? (task.description || '') : '';
    sel.value = task && task.subject_id ? task.subject_id : '';
    $('#fDue').value = task ? (task.due_date || '') : '';
    $('#fStatus').value = task ? task.status : 'pending';
    $('#saveBtn').disabled = false;
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    $('#fTitle').focus();
  }

  function closeDialog() { if (typeof dlg.close === 'function') dlg.close(); else dlg.removeAttribute('open'); }

  async function submitTask(ev) {
    ev.preventDefault();
    var title = $('#fTitle').value.trim();
    var subject = $('#fSubject').value;
    $('#eTitle').textContent = ''; $('#eSubject').textContent = ''; $('#formError').hidden = true;
    var ok = true;
    if (!title) { $('#eTitle').textContent = 'Title is required.'; ok = false; }
    if (!subject) { $('#eSubject').textContent = 'Please choose a subject.'; ok = false; }
    if (!ok) return;

    var payload = {
      title: title,
      description: $('#fDesc').value.trim(),
      subject_id: subject,
      due_date: $('#fDue').value || null,
      status: $('#fStatus').value
    };
    var editing = state.editingId !== null;
    var btn = $('#saveBtn');
    btn.disabled = true; btn.textContent = 'Saving...';
    try {
      if (editing) await BB.call('/api/tasks/' + encodeURIComponent(state.editingId), { method: 'PUT', body: payload });
      else await BB.call('/api/tasks', { method: 'POST', body: payload });
      await loadTasks();
      renderAll();
      closeDialog();
      BB.toast(editing ? 'Task updated' : 'Task added');
    } catch (e) {
      var fe = $('#formError'); fe.textContent = e.message; fe.hidden = false;
    } finally { btn.disabled = false; btn.textContent = 'Save Task'; }
  }

  async function submitSubject(ev) {
    ev.preventDefault();
    var input = $('#subjectName'), err = $('#subjectError');
    var name = input.value.trim();
    err.textContent = '';
    if (!name) { err.textContent = 'Enter a subject name.'; return; }
    var btn = $('#subjectBtn'); btn.disabled = true;
    try {
      await BB.call('/api/subjects', { method: 'POST', body: { subject_name: name } });
      input.value = '';
      await loadSubjects();
      renderAll();
      BB.toast('Subject added');
    } catch (e) { err.textContent = e.message; }
    finally { btn.disabled = false; }
  }

  /* ---------- init ---------- */
  async function loadAll() {
    BB.showLoading($('#boardArea'), 'Loading your planner...');
    try {
      await Promise.all([loadSubjects(), loadTasks()]);
      renderAll();
    } catch (e) { BB.showError($('#boardArea'), 'Something went wrong', e.message, loadAll); }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    if (!(await BB.initApp('planner'))) return;
    dlg = $('#taskDialog');
    $('#addTaskBtn').addEventListener('click', function () {
      if (!state.subjects.length) { BB.toast('Add a subject before creating a task.', true); $('#subjectName').focus(); return; }
      openDialog(null);
    });
    $('#dialogClose').addEventListener('click', closeDialog);
    $('#cancelBtn').addEventListener('click', closeDialog);
    dlg.addEventListener('click', function (e) { if (e.target === dlg) closeDialog(); });
    $('#taskForm').addEventListener('submit', submitTask);
    $('#subjectForm').addEventListener('submit', submitSubject);
    $('#search').addEventListener('input', function (e) { state.q = e.target.value; renderBoard(); });
    $('#subjectFilter').addEventListener('change', function (e) { state.subject = e.target.value; renderBoard(); });
    $('#clearBtn').addEventListener('click', function () {
      state.q = ''; state.subject = ''; state.statusFilter = 'all';
      $('#search').value = ''; $('#subjectFilter').value = '';
      renderStats(); renderBoard();
    });
    loadAll();
  });
})();
