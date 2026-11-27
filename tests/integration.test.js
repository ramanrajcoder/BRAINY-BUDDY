/* Brainy Buddy - integration test.
 *
 * Runs the real Express app (via the real root index.js) against an in-memory PostgreSQL (PGlite) that is
 * loaded from database/schema.sql + database/seed.sql. Only the @neondatabase/serverless driver is swapped for
 * a thin adapter; everything else (routes, SQL, cookies, JWT, static files) is the production code.
 *
 * Run:  npm test
 */
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { PGlite } = require('@electric-sql/pglite');

const ROOT = path.join(__dirname, '..');
const PORT = 4599;
const BASE = `http://127.0.0.1:${PORT}`;

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS', name); }
  else { failed++; console.log('  FAIL', name, extra !== undefined ? '-> ' + JSON.stringify(extra) : ''); }
}

// Tiny cookie jar: one per simulated browser.
function client() {
  let cookie = '';
  return async function req(method, url, body, headers = {}) {
    const res = await fetch(BASE + url, {
      method,
      redirect: 'manual',
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const c of set) {
      const pair = c.split(';')[0];
      cookie = /^token=;?$/.test(pair) || /Expires=Thu, 01 Jan 1970/i.test(c) ? '' : pair;
    }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { /* html */ }
    return { status: res.status, json, text, headers: res.headers, setCookie: set, get cookie() { return cookie; }, setRawCookie(v) { cookie = v; } };
  };
}

(async () => {
  process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123456';
  process.env.NODE_ENV = 'development';
  process.env.PORT = String(PORT);
  process.env.DATABASE_URL = 'postgresql://unused';

  // ---- database: real PostgreSQL semantics via PGlite
  const pg = new PGlite();
  const schema = fs.readFileSync(path.join(ROOT, 'database/schema.sql'), 'utf8');
  const seed = fs.readFileSync(path.join(ROOT, 'database/seed.sql'), 'utf8');

  // ---- swap only the Neon driver for the PGlite adapter
  const origLoad = Module._load;
  Module._load = function (request, ...rest) {
    if (request === '@neondatabase/serverless') {
      return { neon: () => ({ query: async (text, params) => (await pg.query(text, params)).rows }) };
    }
    return origLoad.call(this, request, ...rest);
  };

  console.log('\n[database]');
  await pg.exec(schema);
  await pg.exec(schema); // idempotent
  await pg.exec(seed);
  await pg.exec(seed);   // idempotent, no duplicates
  const tables = (await pg.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1")).rows.map(r => r.table_name);
  check('exactly six tables', JSON.stringify(tables) === JSON.stringify(['careers', 'colleges', 'resources', 'study_tasks', 'subjects', 'users']), tables);
  const counts = (await pg.query('SELECT (SELECT COUNT(*)::int FROM resources) r, (SELECT COUNT(*)::int FROM colleges) c, (SELECT COUNT(*)::int FROM careers) k')).rows[0];
  check('seed counts 20 / 15 / 12 after running twice', counts.r === 20 && counts.c === 15 && counts.k === 12, counts);
  const fks = (await pg.query("SELECT conrelid::regclass::text child, confrelid::regclass::text parent, confdeltype d FROM pg_constraint WHERE contype='f' ORDER BY 1,2")).rows;
  check('FK delete rules: subjects->users CASCADE, tasks->users CASCADE, tasks->subjects SET NULL',
    fks.length === 3 &&
    fks.find(f => f.child === 'subjects' && f.parent === 'users').d === 'c' &&
    fks.find(f => f.child === 'study_tasks' && f.parent === 'users').d === 'c' &&
    fks.find(f => f.child === 'study_tasks' && f.parent === 'subjects').d === 'n', fks);
  const shape = (await pg.query("SELECT career_name, jsonb_array_length(required_skills) s, jsonb_array_length(roadmap) st FROM careers")).rows;
  check('every career has skills and roadmap stages', shape.every(r => r.s > 0 && r.st > 0));
  check('SQL-skill search works', (await pg.query(`SELECT career_name FROM careers WHERE required_skills @> '["SQL"]'::jsonb`)).rows.length > 0);

  // ---- start the real app (root index.js: API + static public/)
  require(path.join(ROOT, 'index.js'));
  await new Promise(r => setTimeout(r, 400));

  const A = client(), B = client(), anon = client();
  const emailA = 'asha@example.com', emailB = 'ravi@example.com';

  console.log('\n[static pages]');
  for (const p of ['index.html', 'login.html', 'register.html', 'dashboard.html', 'planner.html', 'resources.html', 'colleges.html', 'careers.html',
    'css/style.css', 'css/dashboard.css', 'css/modules.css', 'js/common.js', 'js/auth.js', 'js/dashboard.js', 'js/planner.js', 'js/resources.js', 'js/colleges.js', 'js/careers.js']) {
    const r = await anon('GET', '/' + p);
    check(`GET /${p} -> 200`, r.status === 200, r.status);
  }
  check('/ serves the landing page', (await anon('GET', '/')).text.includes('Plan your studies'));

  console.log('\n[auth]');
  let r = await anon('POST', '/api/auth/register', { full_name: 'A', email: 'bad', password: '123', education_level: '' });
  check('register rejects invalid input (400)', r.status === 400 && r.json.success === false, r.json);
  r = await A('POST', '/api/auth/register', { full_name: 'Asha Kumar', email: emailA, password: 'password123', education_level: 'undergraduate' });
  check('STEP 2 register -> 201', r.status === 201 && r.json.success === true, r.json);
  check('register response has no password_hash', !JSON.stringify(r.json).includes('password_hash') && !r.json.data.user.password_hash);
  const cookieHdr = r.setCookie.find(c => c.startsWith('token='));
  check('auth cookie is HttpOnly + SameSite=Lax + Path=/', /HttpOnly/i.test(cookieHdr) && /SameSite=Lax/i.test(cookieHdr) && /Path=\//.test(cookieHdr), cookieHdr);
  r = await anon('POST', '/api/auth/register', { full_name: 'Dup', email: emailA.toUpperCase(), password: 'password123', education_level: 'school' });
  check('duplicate email (case-insensitive) -> 409', r.status === 409, r.json);
  const stored = (await pg.query('SELECT password_hash FROM users WHERE email=$1', [emailA])).rows[0].password_hash;
  check('password stored as bcrypt hash', /^\$2[aby]\$10\$/.test(stored) && stored !== 'password123');
  r = await anon('POST', '/api/auth/login', { email: emailA, password: 'wrong-password' });
  check('login with wrong password -> 401', r.status === 401 && r.json.success === false);
  r = await anon('POST', '/api/auth/login', { email: 'nobody@example.com', password: 'password123' });
  check('login unknown email -> 401', r.status === 401);
  const A2 = client();
  r = await A2('POST', '/api/auth/login', { email: emailA, password: 'password123' });
  check('STEP 3 login -> 200 + user', r.status === 200 && r.json.data.user.email === emailA && !('password_hash' in r.json.data.user), r.json);
  r = await A2('GET', '/api/auth/me');
  check('GET /api/auth/me with cookie -> 200', r.status === 200 && r.json.data.user.full_name === 'Asha Kumar');
  const Ause = A2; // use the logged-in session for the journey

  console.log('\n[protected endpoints without a session]');
  for (const u of ['/api/auth/me', '/api/dashboard', '/api/subjects', '/api/tasks']) {
    r = await anon('GET', u);
    check(`GET ${u} -> 401`, r.status === 401 && r.json.success === false, r.status);
  }
  r = await anon('POST', '/api/tasks', { title: 'x' });
  check('POST /api/tasks without session -> 401', r.status === 401);
  r = await anon('GET', '/api/auth/me', null, { Cookie: 'token=not.a.jwt' });
  check('garbage token -> 401', r.status === 401);
  const jwt = require('jsonwebtoken');
  const forged = jwt.sign({ sub: '00000000-0000-0000-0000-000000000000' }, 'some-other-secret-some-other-secret-0000');
  r = await anon('GET', '/api/auth/me', null, { Cookie: 'token=' + forged });
  check('token signed with the wrong secret -> 401', r.status === 401);
  const noneTok = Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: (await pg.query('SELECT id FROM users LIMIT 1')).rows[0].id })).toString('base64url') + '.';
  r = await anon('GET', '/api/auth/me', null, { Cookie: 'token=' + noneTok });
  check('alg=none token -> 401', r.status === 401);

  console.log('\n[journey: subject, task, complete, dashboard]');
  r = await Ause('GET', '/api/dashboard');
  check('fresh dashboard: zero tasks, zero subjects', r.status === 200 && r.json.data.stats.total_tasks === 0 && r.json.data.stats.total_subjects === 0, r.json);
  check('dashboard catalogue counts present', r.json.data.catalogue.resources === 20 && r.json.data.catalogue.colleges === 15 && r.json.data.catalogue.careers === 12, r.json.data.catalogue);
  check('dashboard has no password_hash', !JSON.stringify(r.json).includes('password_hash'));
  r = await Ause('POST', '/api/subjects', { subject_name: '   ' });
  check('empty subject rejected (400)', r.status === 400);
  r = await Ause('POST', '/api/subjects', { subject_name: 'Mathematics' });
  check('STEP 5 add subject -> 201', r.status === 201 && r.json.data.subject.subject_name === 'Mathematics', r.json);
  const subjId = r.json.data.subject.id;
  r = await Ause('POST', '/api/subjects', { subject_name: 'mathematics' });
  check('duplicate subject name -> 409', r.status === 409, r.json);
  r = await Ause('PUT', '/api/subjects/' + subjId, { subject_name: 'Maths' });
  check('rename subject -> 200', r.status === 200 && r.json.data.subject.subject_name === 'Maths');
  r = await Ause('POST', '/api/tasks', { title: '', subject_id: subjId });
  check('task without title -> 400', r.status === 400);
  r = await Ause('POST', '/api/tasks', { title: 'Bad date', due_date: '2026-02-31' });
  check('impossible due date -> 400', r.status === 400, r.json);
  r = await Ause('POST', '/api/tasks', { title: 'Bad status', status: 'done' });
  check('invalid status -> 400', r.status === 400);
  r = await Ause('POST', '/api/tasks', { title: 'Practice set 12', description: 'Chapter 6', subject_id: subjId, due_date: '2026-12-15' });
  check('STEP 6 create task with deadline -> 201', r.status === 201 && r.json.data.task.due_date === '2026-12-15' && r.json.data.task.status === 'pending', r.json);
  const taskId = r.json.data.task.id;
  r = await Ause('POST', '/api/tasks', { title: 'Overdue one', subject_id: subjId, due_date: '2020-01-01' });
  check('second (overdue) task created', r.status === 201);
  r = await Ause('GET', '/api/dashboard');
  check('dashboard before completion: 2 tasks, 0 completed, 1 overdue', r.json.data.stats.total_tasks === 2 && r.json.data.stats.completed_tasks === 0 && r.json.data.stats.overdue_tasks === 1, r.json.data.stats);
  r = await Ause('PUT', '/api/tasks/' + taskId, { status: 'completed' });
  check('STEP 7 mark task completed -> 200', r.status === 200 && r.json.data.task.status === 'completed' && r.json.data.task.due_date === '2026-12-15', r.json);
  r = await Ause('GET', '/api/dashboard');
  check('STEP 8 dashboard reflects progress (1 of 2 completed)', r.json.data.stats.completed_tasks === 1 && r.json.data.stats.total_tasks === 2 && r.json.data.stats.tasks_by_status.pending === 1, r.json.data.stats);
  check('dashboard upcoming list excludes completed task', r.json.data.upcoming_tasks.every(t => t.id !== taskId));
  r = await Ause('GET', '/api/tasks?status=completed');
  check('task filter by status', r.status === 200 && r.json.data.tasks.length === 1 && r.json.data.tasks[0].subject_name === 'Maths');
  r = await Ause('GET', '/api/tasks?status=hacked');
  check('invalid status filter -> 400', r.status === 400);

  console.log('\n[catalogue]');
  r = await Ause('GET', '/api/resources');
  check('STEP 9 resources -> 20 with resource_url', r.status === 200 && r.json.data.resources.length === 20 && r.json.data.resources.every(x => /^https?:\/\//.test(x.resource_url)));
  r = await Ause('GET', '/api/resources?subject=Databases');
  check('resources filter subject=Databases', r.json.data.resources.length === 3 && r.json.data.resources.every(x => x.subject === 'Databases'), r.json.data.resources.length);
  r = await Ause('GET', '/api/resources?q=' + encodeURIComponent("'; DROP TABLE users; --"));
  check('SQL injection string in search is harmless', r.status === 200 && r.json.data.resources.length === 0);
  check('users table still exists after injection attempt', (await pg.query('SELECT COUNT(*)::int c FROM users')).rows[0].c === 1);
  r = await Ause('GET', '/api/colleges?location=Tamil%20Nadu');
  check('STEP 10 college search by location', r.status === 200 && r.json.data.colleges.length === 10 && r.json.data.colleges.every(c => c.location.includes('Tamil Nadu')), r.json.data.colleges.length);
  r = await Ause('GET', '/api/colleges?q=IIT');
  check('college search by name', r.json.data.colleges.length === 2 && r.json.data.colleges.every(c => /iit/i.test(c.college_name + c.description)), r.json.data.colleges.map(c => c.college_name));
  r = await Ause('GET', '/api/careers');
  const sd = r.json.data.careers.find(c => c.career_name === 'Software Developer');
  check('STEP 11 careers with skills + roadmap arrays', r.status === 200 && r.json.data.careers.length === 12 && Array.isArray(sd.required_skills) && Array.isArray(sd.roadmap) && sd.roadmap[0].title && sd.roadmap[0].duration, sd && sd.roadmap && sd.roadmap[0]);
  r = await Ause('GET', '/api/careers?q=data');
  check('career search', r.json.data.careers.length >= 3);
  r = await anon('GET', '/api/nope');
  check('unknown API route -> JSON 404', r.status === 404 && r.json.success === false);
  r = await anon('POST', '/api/auth/login', null, { 'Content-Type': 'application/json' });
  check('empty login body -> 400 JSON', r.status === 400 && r.json.success === false);
  r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad json' });
  check('malformed JSON -> 400 JSON', r.status === 400 && (await r.json()).success === false);
  r = await anon('GET', '/api/resources');
  check('API responses are Cache-Control: no-store', r.headers.get('cache-control') === 'no-store');

  console.log('\n[isolation between students]');
  r = await B('POST', '/api/auth/register', { full_name: 'Ravi Menon', email: emailB, password: 'password456', education_level: 'school' });
  check('second student registered', r.status === 201);
  r = await B('GET', '/api/tasks');
  check('student B sees none of A\'s tasks', r.status === 200 && r.json.data.tasks.length === 0, r.json);
  r = await B('GET', '/api/subjects');
  check('student B sees none of A\'s subjects', r.json.data.subjects.length === 0);
  r = await B('PUT', '/api/tasks/' + taskId, { status: 'pending', title: 'hijacked' });
  check('B cannot update A\'s task (404)', r.status === 404, r.status);
  r = await B('DELETE', '/api/tasks/' + taskId);
  check('B cannot delete A\'s task (404)', r.status === 404);
  r = await B('PUT', '/api/subjects/' + subjId, { subject_name: 'hijacked' });
  check('B cannot rename A\'s subject (404)', r.status === 404);
  r = await B('DELETE', '/api/subjects/' + subjId);
  check('B cannot delete A\'s subject (404)', r.status === 404);
  r = await B('POST', '/api/tasks', { title: 'Attach to A subject', subject_id: subjId });
  check('B cannot attach a task to A\'s subject (404)', r.status === 404);
  r = await B('POST', '/api/tasks', { title: 'Mine', user_id: (await pg.query('SELECT id FROM users WHERE email=$1', [emailA])).rows[0].id });
  check('user_id in request body is ignored (task owned by B)', r.status === 201 && r.json.data.task.user_id !== (await pg.query('SELECT id FROM users WHERE email=$1', [emailA])).rows[0].id);
  r = await B('GET', '/api/dashboard');
  check('B dashboard counts only B\'s data', r.json.data.stats.total_tasks === 1 && r.json.data.stats.total_subjects === 0, r.json.data.stats);
  const aTask = (await pg.query('SELECT title, status FROM study_tasks WHERE id=$1', [taskId])).rows[0];
  check('A\'s task unchanged in the database', aTask.title === 'Practice set 12' && aTask.status === 'completed', aTask);
  r = await Ause('GET', '/api/tasks/' + 'not-a-uuid');
  r = await Ause('DELETE', '/api/tasks/not-a-uuid');
  check('malformed id -> 400 (no SQL error)', r.status === 400);

  console.log('\n[subject delete keeps tasks (SET NULL)]');
  r = await Ause('DELETE', '/api/subjects/' + subjId);
  check('A deletes own subject -> 200', r.status === 200);
  r = await Ause('GET', '/api/tasks');
  check('A\'s tasks survive with no subject', r.json.data.tasks.length === 2 && r.json.data.tasks.every(t => t.subject_id === null && t.subject_name === null), r.json.data.tasks);

  console.log('\n[task delete + logout]');
  r = await Ause('DELETE', '/api/tasks/' + taskId);
  check('A deletes own task -> 200', r.status === 200);
  r = await Ause('POST', '/api/auth/logout');
  check('STEP 12 logout -> 200 and cookie cleared', r.status === 200 && r.setCookie.some(c => /^token=;/.test(c)));
  r = await Ause('GET', '/api/dashboard');
  check('STEP 13 dashboard after logout -> 401 (frontend redirects to login)', r.status === 401);
  r = await Ause('GET', '/api/auth/me');
  check('/api/auth/me after logout -> 401', r.status === 401);

  console.log('\n[cascade on user delete]');
  await pg.query('DELETE FROM users WHERE email=$1', [emailB]);
  check('deleting a user removes their tasks', (await pg.query("SELECT COUNT(*)::int c FROM study_tasks WHERE title='Mine'")).rows[0].c === 0);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('TEST HARNESS ERROR', e); process.exit(2); });
