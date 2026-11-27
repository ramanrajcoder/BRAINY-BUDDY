/* Brainy Buddy – shared helpers (vanilla JS), loaded by every page */
(function () {
  const BB = {};

  // Same-origin by default (works on Vercel and locally).
  BB.API_BASE = '';

  BB.PAGES = { login: 'login.html', register: 'register.html', dashboard: 'dashboard.html', home: 'index.html' };

  // Sidebar shared by every signed-in page.
  const NAV = [
    ['dashboard', 'dashboard.html', '🏠', 'Dashboard'],
    ['planner', 'planner.html', '📅', 'Study Planner'],
    ['resources', 'resources.html', '📚', 'Learning Resources'],
    ['colleges', 'colleges.html', '🎓', 'College Explorer'],
    ['careers', 'careers.html', '🧭', 'Career Guidance']
  ];

  /* ---------- API ---------- */

  // Fetch wrapper: always sends cookies, always returns {ok,status,data,message}. Never throws.
  BB.api = async function (path, options) {
    const opts = Object.assign({ method: 'GET' }, options || {});
    opts.credentials = 'include';
    opts.headers = Object.assign({ Accept: 'application/json' }, opts.headers || {});
    if (opts.body && typeof opts.body !== 'string') {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    try {
      const res = await fetch(BB.API_BASE + path, opts);
      let json = null;
      try { json = await res.json(); } catch (e) { /* non-JSON body */ }
      if (json && json.success === true) return { ok: true, status: res.status, data: json.data || {}, message: '' };
      const message = (json && json.message) || (res.status === 401 ? 'Your session has expired. Please log in again.' : 'Something went wrong. Please try again.');
      return { ok: false, status: res.status, data: null, message };
    } catch (e) {
      return { ok: false, status: 0, data: null, message: 'Cannot reach the server. Check your connection and try again.' };
    }
  };

  // Like BB.api but returns the data or throws an Error with a friendly message.
  // A 401 on a signed-in page sends the student back to the login page.
  BB.call = async function (path, options) {
    const r = await BB.api(path, options);
    if (r.status === 401) { window.location.replace(BB.PAGES.login); throw new Error(r.message); }
    if (!r.ok) throw new Error(r.message);
    return r.data;
  };

  // GET /api/auth/me → user object or null
  BB.getMe = async function () {
    const r = await BB.api('/api/auth/me');
    if (!r.ok) return null;
    return r.data.user || null;
  };

  BB.requireAuth = async function () {
    const user = await BB.getMe();
    if (!user) { window.location.replace(BB.PAGES.login); return null; }
    return user;
  };

  BB.redirectIfAuthed = async function () {
    const user = await BB.getMe();
    if (user) window.location.replace(BB.PAGES.dashboard);
    return user;
  };

  BB.logout = async function () {
    await BB.api('/api/auth/logout', { method: 'POST' });
    window.location.replace(BB.PAGES.login);
  };

  /* ---------- small utilities ---------- */

  BB.userName = function (u) {
    if (!u) return '';
    return u.full_name || (u.email ? u.email.split('@')[0] : '');
  };

  BB.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  };

  // Accepts 'YYYY-MM-DD' (plain dates from the API) or any date string.
  BB.formatDate = function (v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
    const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(v);
    if (isNaN(d)) return String(v || '');
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  BB.todayStr = function () {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };

  // Create an element; text is set with textContent so it is always safe.
  BB.el = function (tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  };

  BB.unique = function (arr) {
    const seen = {}, out = [];
    arr.forEach(v => { if (v && !seen[v.toLowerCase()]) { seen[v.toLowerCase()] = true; out.push(v); } });
    return out.sort((a, b) => a.localeCompare(b));
  };

  // Only http(s) links are ever rendered as clickable.
  BB.safeUrl = function (u) {
    u = String(u == null ? '' : u).trim();
    if (!u) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
    try {
      const p = new URL(u);
      return (p.protocol === 'http:' || p.protocol === 'https:') ? p.href : '';
    } catch (e) { return ''; }
  };

  BB.fillSelect = function (sel, label, values, current) {
    sel.textContent = '';
    const first = BB.el('option', '', label); first.value = '';
    sel.appendChild(first);
    values.forEach(v => { const o = BB.el('option', '', v); o.value = v; sel.appendChild(o); });
    sel.value = current || '';
  };

  let toastTimer;
  BB.toast = function (msg, isError) {
    const old = document.querySelector('.toast');
    if (old) old.remove();
    const t = BB.el('div', 'toast' + (isError ? ' error' : ''), msg);
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), 3500);
  };

  // Loading / empty / error boxes used inside a container element.
  BB.showLoading = function (box, msg) {
    box.textContent = '';
    const s = BB.el('div', 'bb-state');
    s.appendChild(BB.el('div', 'bb-spinner'));
    s.appendChild(BB.el('p', '', msg));
    box.appendChild(s);
  };
  BB.showEmpty = function (box, title, msg) {
    const s = BB.el('div', 'bb-state');
    s.appendChild(BB.el('h3', '', title));
    s.appendChild(BB.el('p', '', msg));
    box.appendChild(s);
  };
  BB.showError = function (box, title, msg, retry) {
    box.textContent = '';
    const s = BB.el('div', 'bb-state bb-state-error');
    s.appendChild(BB.el('h3', '', title));
    s.appendChild(BB.el('p', '', msg));
    if (retry) {
      const b = BB.el('button', 'bb-btn bb-btn-primary', 'Try again');
      b.type = 'button'; b.style.marginTop = '12px';
      b.addEventListener('click', retry);
      s.appendChild(b);
    }
    box.appendChild(s);
  };

  /* ---------- signed-in app shell ---------- */

  // Protects the page, builds the shared sidebar, wires the menu + logout, then reveals #page.
  // Returns the user, or null when the student was redirected to login.
  BB.initApp = async function (activeKey) {
    const user = await BB.requireAuth();
    if (!user) return null;

    const sb = document.getElementById('sidebar');
    sb.innerHTML =
      '<a class="brand" href="dashboard.html"><span class="brand-mark">B</span>Brainy Buddy</a>' +
      '<nav class="side-nav">' +
      NAV.map(n => '<a href="' + n[1] + '"' + (n[0] === activeKey ? ' class="active" aria-current="page"' : '') + '>' + n[2] + ' ' + n[3] + '</a>').join('') +
      '<button class="logout" type="button" data-logout>🚪 Logout</button></nav>';
    sb.querySelector('[data-logout]').addEventListener('click', BB.logout);

    const name = BB.userName(user) || 'Student';
    const nameEl = document.getElementById('userName');
    if (nameEl) nameEl.textContent = name;
    const av = document.getElementById('avatar');
    if (av) av.textContent = name.trim().charAt(0).toUpperCase() || 'S';

    const sc = document.getElementById('scrim'), btn = document.getElementById('menuBtn');
    const toggle = open => { sb.classList.toggle('open', open); sc.classList.toggle('open', open); btn.setAttribute('aria-expanded', open); };
    btn.addEventListener('click', () => toggle(!sb.classList.contains('open')));
    sc.addEventListener('click', () => toggle(false));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') toggle(false); });

    document.getElementById('page').classList.remove('hidden');
    return user;
  };

  /* ---------- public pages ---------- */

  // Public-page nav: mobile toggle + logout buttons anywhere on the page.
  BB.initNav = function () {
    const t = document.querySelector('.nav-toggle'), l = document.querySelector('.nav-links');
    if (t && l) t.addEventListener('click', () => {
      const open = l.classList.toggle('open');
      t.setAttribute('aria-expanded', open);
    });
    document.querySelectorAll('[data-logout]').forEach(b => b.addEventListener('click', BB.logout));
  };

  // Landing page: show "Go to dashboard" when a session already exists.
  BB.initHome = async function () {
    const user = await BB.getMe();
    if (!user) return;
    document.querySelectorAll('[data-guest]').forEach(el => el.classList.add('hidden'));
    document.querySelectorAll('[data-authed]').forEach(el => el.classList.remove('hidden'));
  };

  document.addEventListener('DOMContentLoaded', () => {
    BB.initNav();
    if (document.body.dataset.page === 'home') BB.initHome();
  });

  window.BB = BB;
})();
