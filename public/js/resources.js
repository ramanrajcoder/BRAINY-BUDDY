/* Brainy Buddy - Learning Resources (GET /api/resources) */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var el = BB.el;
  var state = { items: [], q: '', category: '', subject: '' };

  function renderFilters() {
    var cats = BB.unique(state.items.map(function (r) { return r.category; }));
    var subs = BB.unique(state.items.map(function (r) { return r.subject; }));
    BB.fillSelect($('#categoryFilter'), 'All categories', cats, state.category);
    BB.fillSelect($('#subjectFilter'), 'All subjects', subs, state.subject);
    var chips = $('#categoryChips');
    chips.textContent = '';
    [''].concat(cats).forEach(function (c) {
      var b = el('button', 'bb-chip' + (state.category === c ? ' active' : ''), c || 'All');
      b.type = 'button';
      b.addEventListener('click', function () { state.category = c; renderFilters(); renderResults(); });
      chips.appendChild(b);
    });
  }

  function matches(r) {
    if (state.category && r.category !== state.category) return false;
    if (state.subject && r.subject !== state.subject) return false;
    var q = state.q.trim().toLowerCase();
    if (!q) return true;
    return [r.title, r.description, r.category, r.subject].join(' ').toLowerCase().indexOf(q) !== -1;
  }

  function card(r) {
    var c = el('article', 'bb-card');
    c.appendChild(el('h3', '', r.title));
    var tags = el('div', 'bb-tags');
    if (r.category) tags.appendChild(el('span', 'bb-tag', r.category));
    if (r.subject) tags.appendChild(el('span', 'bb-tag bb-tag-grey', r.subject));
    if (tags.childNodes.length) c.appendChild(tags);
    if (r.description) c.appendChild(el('p', '', r.description));
    var actions = el('div', 'bb-card-actions');
    var href = BB.safeUrl(r.resource_url);
    if (href) {
      var a = el('a', 'bb-btn bb-btn-primary bb-btn-sm', 'Open resource');
      a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.setAttribute('aria-label', 'Open ' + r.title + ' in a new tab');
      actions.appendChild(a);
    } else {
      actions.appendChild(el('span', 'bb-tag bb-tag-grey', 'No link available'));
    }
    c.appendChild(actions);
    return c;
  }

  function renderResults() {
    var box = $('#results');
    box.textContent = '';
    var list = state.items.filter(matches);
    $('#count').textContent = state.items.length ? 'Showing ' + list.length + ' of ' + state.items.length + ' resources' : '';
    if (!state.items.length) return BB.showEmpty(box, 'No resources available', 'Check back soon for new learning material.');
    if (!list.length) return BB.showEmpty(box, 'No resources match your filters', 'Try a different search term or clear the filters.');
    var grid = el('div', 'bb-grid');
    list.forEach(function (r) { grid.appendChild(card(r)); });
    box.appendChild(grid);
  }

  async function load() {
    BB.showLoading($('#results'), 'Loading resources...');
    try {
      state.items = (await BB.call('/api/resources')).resources || [];
      renderFilters();
      renderResults();
    } catch (e) { BB.showError($('#results'), 'Could not load resources', e.message, load); }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    if (!(await BB.initApp('resources'))) return;
    $('#search').addEventListener('input', function (e) { state.q = e.target.value; renderResults(); });
    $('#categoryFilter').addEventListener('change', function (e) { state.category = e.target.value; renderFilters(); renderResults(); });
    $('#subjectFilter').addEventListener('change', function (e) { state.subject = e.target.value; renderResults(); });
    $('#clearBtn').addEventListener('click', function () {
      state.q = ''; state.category = ''; state.subject = '';
      $('#search').value = '';
      renderFilters(); renderResults();
    });
    load();
  });
})();
