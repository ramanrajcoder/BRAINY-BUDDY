/* Brainy Buddy - College Explorer (GET /api/colleges) */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var el = BB.el;
  var state = { items: [], q: '', location: '', course: '' };

  // `course` is a comma-separated list in the database.
  function courses(c) {
    return String(c.course || '').split(/[,;|]/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function matches(c) {
    if (state.location && c.location !== state.location) return false;
    if (state.course && !courses(c).some(function (x) { return x.toLowerCase() === state.course.toLowerCase(); })) return false;
    var q = state.q.trim().toLowerCase();
    if (!q) return true;
    return [c.college_name, c.location, c.course, c.description, c.eligibility].join(' ').toLowerCase().indexOf(q) !== -1;
  }

  function metaRow(label, value) {
    var s = el('span');
    s.appendChild(el('b', '', label + ': '));
    s.appendChild(document.createTextNode(value));
    return s;
  }

  function card(c) {
    var d = el('article', 'bb-card');
    d.appendChild(el('h3', '', c.college_name));
    var meta = el('div', 'bb-meta');
    if (c.location) meta.appendChild(metaRow('Location', c.location));
    if (c.eligibility) meta.appendChild(metaRow('Eligibility', c.eligibility));
    if (meta.childNodes.length) d.appendChild(meta);
    var cs = courses(c);
    if (cs.length) {
      var tags = el('div', 'bb-tags');
      cs.forEach(function (x) { tags.appendChild(el('span', 'bb-tag', x)); });
      d.appendChild(tags);
    }
    if (c.description) d.appendChild(el('p', '', c.description));
    var actions = el('div', 'bb-card-actions');
    var href = BB.safeUrl(c.website);
    if (href) {
      var a = el('a', 'bb-btn bb-btn-primary bb-btn-sm', 'Visit website');
      a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.setAttribute('aria-label', 'Visit ' + c.college_name + ' website in a new tab');
      actions.appendChild(a);
    } else {
      actions.appendChild(el('span', 'bb-tag bb-tag-grey', 'Website not available'));
    }
    d.appendChild(actions);
    return d;
  }

  function render() {
    var box = $('#results');
    box.textContent = '';
    var list = state.items.filter(matches);
    $('#count').textContent = state.items.length ? 'Showing ' + list.length + ' of ' + state.items.length + ' colleges' : '';
    if (!state.items.length) return BB.showEmpty(box, 'No colleges available', 'College listings will appear here once they are added.');
    if (!list.length) return BB.showEmpty(box, 'No colleges match your search', 'Try a different keyword or clear the filters.');
    var grid = el('div', 'bb-grid');
    list.forEach(function (c) { grid.appendChild(card(c)); });
    box.appendChild(grid);
  }

  function renderFilters() {
    BB.fillSelect($('#locationFilter'), 'All locations', BB.unique(state.items.map(function (c) { return c.location; })), state.location);
    var all = [];
    state.items.forEach(function (c) { all = all.concat(courses(c)); });
    BB.fillSelect($('#courseFilter'), 'All courses', BB.unique(all), state.course);
  }

  async function load() {
    BB.showLoading($('#results'), 'Loading colleges...');
    try {
      state.items = (await BB.call('/api/colleges')).colleges || [];
      renderFilters();
      render();
    } catch (e) { BB.showError($('#results'), 'Could not load colleges', e.message, load); }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    if (!(await BB.initApp('colleges'))) return;
    $('#search').addEventListener('input', function (e) { state.q = e.target.value; render(); });
    $('#locationFilter').addEventListener('change', function (e) { state.location = e.target.value; render(); });
    $('#courseFilter').addEventListener('change', function (e) { state.course = e.target.value; render(); });
    $('#clearBtn').addEventListener('click', function () {
      state.q = ''; state.location = ''; state.course = '';
      $('#search').value = ''; $('#locationFilter').value = ''; $('#courseFilter').value = '';
      render();
    });
    load();
  });
})();
