-- Brainy Buddy - database schema (Neon PostgreSQL)
-- Safe to run more than once: every statement is idempotent and nothing is dropped.
-- Run in the Neon SQL Editor, or:  psql "$DATABASE_URL" -f database/schema.sql

-- ---------------------------------------------------------------------------
-- 1. users
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name       VARCHAR(100) NOT NULL,
  email           VARCHAR(254) NOT NULL UNIQUE,      -- stored lower-case by the API
  password_hash   TEXT         NOT NULL,             -- bcrypt hash, never sent to the browser
  education_level VARCHAR(100) NOT NULL,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 2. subjects (private to a user)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS subjects (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_name VARCHAR(100) NOT NULL,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_subjects_user_id ON subjects (user_id);
-- A student cannot have two subjects with the same name (case-insensitive).
CREATE UNIQUE INDEX IF NOT EXISTS uq_subjects_user_name ON subjects (user_id, LOWER(subject_name));

-- ---------------------------------------------------------------------------
-- 3. study_tasks (private to a user)
--    Deleting the user removes their tasks (CASCADE).
--    Deleting a subject keeps its tasks, they just become "no subject" (SET NULL).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS study_tasks (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID         NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  subject_id  UUID                  REFERENCES subjects(id) ON DELETE SET NULL,
  title       VARCHAR(200) NOT NULL,
  description TEXT,
  due_date    DATE,
  status      VARCHAR(20)  NOT NULL DEFAULT 'pending',
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT study_tasks_status_check CHECK (status IN ('pending', 'in_progress', 'completed'))
);
CREATE INDEX IF NOT EXISTS idx_study_tasks_user_status ON study_tasks (user_id, status);
CREATE INDEX IF NOT EXISTS idx_study_tasks_user_due    ON study_tasks (user_id, due_date);
CREATE INDEX IF NOT EXISTS idx_study_tasks_subject_id  ON study_tasks (subject_id);

-- ---------------------------------------------------------------------------
-- 4. resources (shared catalogue)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS resources (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title        VARCHAR(200) NOT NULL UNIQUE,
  description  TEXT,
  category     VARCHAR(60)  NOT NULL,     -- e.g. Video Course, Practice, Reference
  subject      VARCHAR(100) NOT NULL,     -- e.g. Mathematics, Databases
  resource_url TEXT         NOT NULL,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_resources_category ON resources (category);
CREATE INDEX IF NOT EXISTS idx_resources_subject  ON resources (subject);

-- ---------------------------------------------------------------------------
-- 5. colleges (shared catalogue). `course` is a comma-separated list of courses.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS colleges (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_name VARCHAR(200) NOT NULL UNIQUE,
  location     VARCHAR(150) NOT NULL,
  course       TEXT         NOT NULL,
  eligibility  TEXT,
  website      TEXT,
  description  TEXT,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_colleges_location ON colleges (location);

-- ---------------------------------------------------------------------------
-- 6. careers (shared catalogue)
--    required_skills: JSON array of strings            e.g. ["SQL","Python"]
--    roadmap:         JSON array of stage objects      e.g. [{"title":"..","description":"..","duration":".."}]
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS careers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  career_name     VARCHAR(150) NOT NULL UNIQUE,
  description     TEXT,
  required_skills JSONB        NOT NULL DEFAULT '[]'::jsonb,
  roadmap         JSONB        NOT NULL DEFAULT '[]'::jsonb,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT careers_skills_is_array  CHECK (jsonb_typeof(required_skills) = 'array'),
  CONSTRAINT careers_roadmap_is_array CHECK (jsonb_typeof(roadmap) = 'array')
);
CREATE INDEX IF NOT EXISTS idx_careers_required_skills ON careers USING GIN (required_skills);
