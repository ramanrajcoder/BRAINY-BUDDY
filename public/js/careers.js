/* Brainy Buddy - Career Guidance (GET /api/careers)
   required_skills: ["SQL", ...]   roadmap: [{ title, description, duration }, ...] */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var el = BB.el;
  var state = { items: [], q: '', skill: '' };

  function skillsOf(c) { return Array.isArray(c.required_skills) ? c.required_skills.map(String) : []; }
  function stagesOf(c) { return Array.isArray(c.roadmap) ? c.roadmap : []; }

  function renderFilters() {
    var skills = [];
    state.items.forEach(function (c) { skills = skills.concat(skillsOf(c)); });
    BB.fillSelect($('#skillFilter'), 'All skills', BB.unique(skills), state.skill);
  }

  function matches(c) {
    if (state.skill && !skillsOf(c).some(function (s) { return s.toLowerCase() === state.skill.toLowerCase(); })) return false;
    var q = state.q.trim().toLowerCase();
    if (!q) return true;
    return [c.career_name, c.description, skillsOf(c).join(' ')].join(' ').toLowerCase().indexOf(q) !== -1;
  }

  function card(c) {
    var d = el('article', 'bb-card');
    d.appendChild(el('h3', '', c.career_name));
    if (c.description) d.appendChild(el('p', '', c.description));
    var skills = skillsOf(c);
    if (skills.length) {
      var row = el('div', 'bb-tags');
      skills.slice(0, 5).forEach(function (s) { row.appendChild(el('span', 'bb-tag bb-tag-grey', s)); });
      if (skills.length > 5) row.appendChild(el('span', 'bb-tag bb-tag-grey', '+' + (skills.length - 5) + ' more'));
      d.appendChild(row);
    }
    var actions = el('div', 'bb-card-actions');
    var n = stagesOf(c).length;
    var btn = el('button', 'bb-btn bb-btn-primary bb-btn-sm', n ? 'View roadmap (' + n + ' stages)' : 'View details');
    btn.type = 'button';
    btn.addEventListener('click', function () { openDetail(c); });
    actions.appendChild(btn);
    d.appendChild(actions);
    return d;
  }

  function render() {
    var box = $('#results');
    box.textContent = '';
    var list = state.items.filter(matches);
    $('#count').textContent = state.items.length ? 'Showing ' + list.length + ' of ' + state.items.length + ' careers' : '';
    if (!state.items.length) return BB.showEmpty(box, 'No careers available', 'Career guidance content will appear here once it is added.');
    if (!list.length) return BB.showEmpty(box, 'No careers match your search', 'Try a different keyword or clear the filters.');
    var grid = el('div', 'bb-grid');
    list.forEach(function (c) { grid.appendChild(card(c)); });
    box.appendChild(grid);
  }

  function openDetail(c) {
    var dlg = $('#careerDialog');
    $('#careerTitle').textContent = c.career_name;
    var body = $('#careerBody');
    body.textContent = '';
    if (c.description) { var p = el('p', '', c.description); body.appendChild(p); }

    var skills = skillsOf(c);
    if (skills.length) {
      body.appendChild(el('h3', 'bb-section-title', 'Required skills'));
      var sk = el('div', 'bb-tags');
      skills.forEach(function (s) { sk.appendChild(el('span', 'bb-tag', s)); });
      body.appendChild(sk);
    }

    body.appendChild(el('h3', 'bb-section-title', 'Roadmap'));
    var stages = stagesOf(c);
    if (!stages.length) {
      body.appendChild(el('p', '', 'No roadmap is available for this career yet.'));
    } else {
      var ol = el('ol', 'bb-roadmap');
      stages.forEach(function (s, i) {
        var li = el('li', 'bb-stage');
        li.appendChild(el('span', 'bb-stage-num', String(i + 1)));
        var box = el('div', 'bb-stage-body');
        box.appendChild(el('h4', '', s.title || 'Stage ' + (i + 1)));
        if (s.description) box.appendChild(el('p', '', s.description));
        if (s.duration) {
          var tags = el('div', 'bb-tags');
          tags.appendChild(el('span', 'bb-tag bb-tag-grey', s.duration));
          box.appendChild(tags);
        }
        li.appendChild(box);
        ol.appendChild(li);
      });
      body.appendChild(ol);
    }
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  }

  function closeDetail() {
    var dlg = $('#careerDialog');
    if (typeof dlg.close === 'function') dlg.close(); else dlg.removeAttribute('open');
  }

  async function load() {
    BB.showLoading($('#results'), 'Loading careers...');
    try {
      state.items = (await BB.call('/api/careers')).careers || [];
      renderFilters();
      render();
    } catch (e) { BB.showError($('#results'), 'Could not load careers', e.message, load); }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    if (!(await BB.initApp('careers'))) return;
    $('#search').addEventListener('input', function (e) { state.q = e.target.value; render(); });
    $('#skillFilter').addEventListener('change', function (e) { state.skill = e.target.value; render(); });
    $('#clearBtn').addEventListener('click', function () {
      state.q = ''; state.skill = '';
      $('#search').value = ''; $('#skillFilter').value = '';
      render();
    });
    $('#careerClose').addEventListener('click', closeDetail);
    $('#careerDialog').addEventListener('click', function (e) { if (e.target === e.currentTarget) closeDetail(); });
    load();
  });
})();
