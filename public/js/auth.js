/* Brainy Buddy – login & register */
(function () {
  // Request field names sent to the backend. If the backend team uses different names, change them here only.
  const FIELDS = { fullName: 'full_name', email: 'email', password: 'password', educationLevel: 'education_level' };
  const MIN_PASSWORD = 8;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function setFieldError(input, msg) {
    const f = input.closest('.field');
    f.classList.toggle('invalid', !!msg);
    f.querySelector('.field-error').textContent = msg || '';
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  }
  function showAlert(form, type, msg) {
    const a = form.querySelector('.alert');
    a.className = 'alert ' + type;
    a.textContent = msg;
    a.classList.remove('hidden');
  }
  function hideAlert(form) { form.querySelector('.alert').classList.add('hidden'); }
  function setLoading(btn, on, label) {
    btn.disabled = on;
    btn.innerHTML = on ? '<span class="spinner"></span> Please wait…' : BB.esc(label);
  }

  const rules = {
    full_name: v => (v.trim().length < 2 ? 'Enter your full name.' : ''),
    email: v => (!EMAIL_RE.test(v.trim()) ? 'Enter a valid email address.' : ''),
    password: (v, mode) => (!v ? 'Enter your password.' : mode === 'register' && v.length < MIN_PASSWORD ? 'Use at least ' + MIN_PASSWORD + ' characters.' : ''),
    education: v => (!v ? 'Choose your education level.' : '')
  };

  function bind(form, mode) {
    const btn = form.querySelector('button[type="submit"]');
    const label = btn.textContent;
    form.addEventListener('submit', async e => {
      e.preventDefault();
      hideAlert(form);
      const f = form.elements;
      const checks = [[f.email, rules.email(f.email.value)], [f.password, rules.password(f.password.value, mode)]];
      if (mode === 'register') {
        checks.unshift([f.fullName, rules.full_name(f.fullName.value)]);
        checks.push([f.educationLevel, rules.education(f.educationLevel.value)]);
      }
      let firstBad = null;
      checks.forEach(([input, msg]) => { setFieldError(input, msg); if (msg && !firstBad) firstBad = input; });
      if (firstBad) { firstBad.focus(); return; }

      const body = { [FIELDS.email]: f.email.value.trim(), [FIELDS.password]: f.password.value };
      if (mode === 'register') {
        body[FIELDS.fullName] = f.fullName.value.trim();
        body[FIELDS.educationLevel] = f.educationLevel.value;
      }
      setLoading(btn, true, label);
      const r = await BB.api(mode === 'login' ? '/api/auth/login' : '/api/auth/register', { method: 'POST', body });
      if (!r.ok) { setLoading(btn, false, label); showAlert(form, 'error', r.message); return; }
      f.password.value = ''; // never keep the password around
      if (mode === 'register') {
        // Register may or may not start a session; check, otherwise send to login.
        const user = await BB.getMe();
        if (user) { window.location.replace(BB.PAGES.dashboard); return; }
        showAlert(form, 'success', 'Account created. Redirecting to login…');
        setTimeout(() => window.location.replace(BB.PAGES.login), 1200);
        return;
      }
      window.location.replace(BB.PAGES.dashboard);
    });
    form.querySelectorAll('input,select').forEach(i => i.addEventListener('input', () => setFieldError(i, '')));
  }

  document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('authForm');
    if (!form) return;
    BB.redirectIfAuthed(); // already logged in → dashboard
    bind(form, form.dataset.mode);
  });
})();
