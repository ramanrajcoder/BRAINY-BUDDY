# Brainy Buddy

A centralised student platform: dashboard, study planner, learning resources, college explorer and career roadmaps.

**Stack:** HTML5 · CSS3 · vanilla JavaScript · Node.js + Express (CommonJS) · Neon PostgreSQL (`@neondatabase/serverless`) · bcryptjs + JWT in HTTP-only cookies · Vercel.

## Project structure

```
BRAINY-BUDDY/
├── public/            static site (served as-is)
│   ├── *.html         index, login, register, dashboard, planner, resources, colleges, careers
│   ├── css/           style.css (design system) · dashboard.css (app shell) · modules.css (module pages)
│   └── js/            common.js (shared helpers, sidebar, auth guard) + one script per page
├── api/               Express app (also the Vercel serverless function)
│   ├── index.js       mounts all routes under /api, error handler
│   ├── db.js          Neon connection + parameterised query helpers
│   ├── middleware/auth.js   JWT cookie + requireAuth
│   └── routes/        auth, subjects, tasks, resources, colleges, careers, dashboard
├── database/          schema.sql · seed.sql
├── tests/             integration test (npm test)
├── index.js           local development server (API + public/)
├── vercel.json · .vercelignore · package.json · .env.example
```

## Run locally

1. Create a free Neon project at <https://neon.tech> and copy the connection string.
2. `cp .env.example .env`, then set `DATABASE_URL` and a `JWT_SECRET` (min 32 chars):
   `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
3. Create the tables and sample data (Neon dashboard → SQL Editor → paste and run each file, in this order):
   `database/schema.sql`, then `database/seed.sql`
   (or `psql "$DATABASE_URL" -f database/schema.sql -f database/seed.sql`).
4. ```
   npm install
   npm start
   ```
5. Open <http://localhost:3000>.

Both SQL files are safe to re-run: nothing is dropped and seed rows are inserted with `ON CONFLICT DO NOTHING`.

## Run the tests

```
npm install
npm test
```

The test starts the real app against an in-memory PostgreSQL (PGlite) loaded from `schema.sql` and `seed.sql`, and walks the full student journey plus security and isolation checks. It does **not** contact Neon.

## Deploy to Vercel

1. Push this folder to a GitHub repository (`.env` is git-ignored).
2. In Vercel: **Add New → Project →** import the repository. Framework preset: **Other**. Leave build command empty. (`vercel.json` already sets the output directory to `public` and routes `/api/*` to `api/index.js`.)
3. Under **Settings → Environment Variables** add `DATABASE_URL` and `JWT_SECRET` (Production, Preview and Development).
4. Deploy, then open `https://<your-project>.vercel.app/api/health`; it should return `{"success":true,"data":{"status":"ok"}}`.
5. Register an account on the site and walk through the pages.

Notes
- `.vercelignore` excludes the root `index.js` (local-only) so Vercel uses `api/index.js` as the function.
- The login cookie is `HttpOnly`, `SameSite=Lax`, and `Secure` on Vercel (HTTPS). Locally keep `NODE_ENV=development` so it works over `http://localhost`.
- Run `schema.sql` / `seed.sql` against the Neon database **before** the first sign-up.

## API

All responses are `{ "success": true, "data": {...} }` or `{ "success": false, "message": "..." }`.

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/auth/register` | – | `full_name, email, password (8-72), education_level`; starts a session |
| POST | `/api/auth/login` | – | `email, password` |
| POST | `/api/auth/logout` | – | clears the cookie |
| GET | `/api/auth/me` | yes | current user |
| GET/POST | `/api/subjects` | yes | body `{ subject_name }` |
| PUT/DELETE | `/api/subjects/:id` | yes | own subjects only; deleting keeps tasks (subject becomes empty) |
| GET/POST | `/api/tasks` | yes | `title, description, subject_id, due_date (YYYY-MM-DD), status`; `GET ?status=&subject_id=` |
| PUT/DELETE | `/api/tasks/:id` | yes | own tasks only; `status` is `pending`, `in_progress` or `completed` |
| GET | `/api/resources` | – | shared catalogue, filters `?category= &subject= &q=` |
| GET | `/api/colleges` | – | shared catalogue, filters `?course= &location= &q=` |
| GET | `/api/careers` | – | shared catalogue, filter `?q=`; `required_skills` and `roadmap` are JSON arrays |
| GET | `/api/dashboard` | yes | stats, upcoming tasks, recent subjects, catalogue counts |

## Data model

`users` → `subjects` (CASCADE) and `study_tasks` (CASCADE); `study_tasks.subject_id` → `subjects` (SET NULL).
`resources`, `colleges`, `careers` are shared read-only catalogues. `password_hash` is never returned by any endpoint.

## Seed data

20 resources, 15 colleges, 12 careers. Links, eligibility and admission routes are starting points written from general knowledge; verify them before treating them as authoritative, and edit `database/seed.sql` as needed.
