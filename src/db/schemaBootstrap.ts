import { ensureDatabasePoolReady, pool } from './index.ts';

const SCHEMA_BOOTSTRAP_SQL = `
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('admin', 'manager', 'member');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE project_status AS ENUM ('active', 'on_hold', 'completed');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE task_priority AS ENUM ('low', 'medium', 'high', 'urgent');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE task_status AS ENUM ('backlog', 'todo', 'in_progress', 'review', 'done');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS workspace_settings (
  id SERIAL PRIMARY KEY,
  company_name TEXT NOT NULL DEFAULT 'SM3 Flow',
  require_invite BOOLEAN NOT NULL DEFAULT FALSE,
  allowed_domains JSONB NOT NULL DEFAULT '[]'::jsonb,
  departments JSONB NOT NULL DEFAULT '["IT","Product","Design","Operations","Marketing","Finance","Leadership"]'::jsonb,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS profiles (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  department TEXT NOT NULL DEFAULT 'IT',
  role user_role NOT NULL DEFAULT 'member',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS invitations (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  role user_role NOT NULL DEFAULT 'member',
  department TEXT NOT NULL DEFAULT 'IT',
  invited_by_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
  accepted_at TIMESTAMP,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS projects (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  department TEXT NOT NULL DEFAULT 'General',
  status project_status NOT NULL DEFAULT 'active',
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMP,
  start_date TEXT,
  end_date TEXT,
  created_by_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS project_members (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  project_role TEXT NOT NULL DEFAULT 'contributor',
  assigned_by_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS project_members_project_user_idx
  ON project_members (project_id, user_id);

CREATE TABLE IF NOT EXISTS tasks (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  status task_status NOT NULL DEFAULT 'todo',
  priority task_priority NOT NULL DEFAULT 'medium',
  position DOUBLE PRECISION NOT NULL DEFAULT 1000,
  assignee_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
  reporter_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  due_date TEXT,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_milestone BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMP,
  deleted_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subtasks (
  id SERIAL PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  position INTEGER NOT NULL DEFAULT 0,
  assignee_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS task_attachments (
  id SERIAL PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  uploaded_by_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  storage_name TEXT NOT NULL UNIQUE,
  file_size INTEGER NOT NULL,
  mime_type TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS task_comments (
  id SERIAL PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  mentioned_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  task_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
  actor_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  changes JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS tasks_project_status_idx ON tasks (project_id, status);
CREATE INDEX IF NOT EXISTS tasks_assignee_idx ON tasks (assignee_id);
CREATE INDEX IF NOT EXISTS tasks_deleted_at_idx ON tasks (deleted_at);
CREATE INDEX IF NOT EXISTS activity_logs_project_created_idx ON activity_logs (project_id, created_at DESC);

INSERT INTO workspace_settings (company_name, require_invite, allowed_domains, departments)
SELECT 'SM3 Flow', FALSE, '[]'::jsonb, '["IT","Product","Design","Operations","Marketing","Finance","Leadership"]'::jsonb
WHERE NOT EXISTS (SELECT 1 FROM workspace_settings);
`;

const SOFT_MIGRATE_SQL = `
DO $$ BEGIN
  CREATE TYPE finance_expense_status AS ENUM ('draft', 'pending', 'approved', 'rejected', 'paid');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE projects ADD COLUMN IF NOT EXISTS budget_amount_cents INTEGER;

CREATE TABLE IF NOT EXISTS finance_expenses (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'SZL',
  category TEXT NOT NULL DEFAULT 'Other',
  status finance_expense_status NOT NULL DEFAULT 'pending',
  incurred_on TEXT NOT NULL,
  created_by_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  approved_by_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMP,
  deleted_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS finance_expenses_project_idx ON finance_expenses (project_id, deleted_at);
CREATE INDEX IF NOT EXISTS finance_expenses_status_idx ON finance_expenses (status);

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP;
ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS departments JSONB NOT NULL DEFAULT '["IT","Product","Design","Operations","Marketing","Finance","Leadership"]'::jsonb;
CREATE INDEX IF NOT EXISTS tasks_deleted_at_idx ON tasks (deleted_at);
`;

let schemaReady = false;
let schemaBootstrapPromise: Promise<void> | null = null;

export async function ensureDatabaseSchema(): Promise<void> {
  if (schemaReady) return;
  if (!schemaBootstrapPromise) {
    schemaBootstrapPromise = (async () => {
      try {
        await ensureDatabasePoolReady();
        const check = await pool.query<{ exists: string | null }>(
          "SELECT to_regclass('public.profiles') AS exists",
        );
        if (!check.rows[0]?.exists) {
          await pool.query(SCHEMA_BOOTSTRAP_SQL);
        }
        // Idempotent soft migrations for existing production DBs
        await pool.query(SOFT_MIGRATE_SQL);
        schemaReady = true;
      } catch (err) {
        schemaBootstrapPromise = null;
        throw err;
      }
    })();
  }
  return schemaBootstrapPromise;
}
