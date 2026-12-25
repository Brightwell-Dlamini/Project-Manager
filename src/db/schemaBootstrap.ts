/**
 * Soft schema bootstrap — creates missing enums/tables/columns without destructive migrations.
 * Safe to call on every request (idempotent). Used so Vercel/production never hard-fails on missing tables.
 */
import { pool } from './index.ts';

let bootstrapPromise: Promise<void> | null = null;
let bootstrapped = false;

async function runBootstrap(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Enums
    await client.query(`
      DO $$ BEGIN
        CREATE TYPE user_role AS ENUM ('admin', 'manager', 'member');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    await client.query(`
      DO $$ BEGIN
        CREATE TYPE project_status AS ENUM ('active', 'on_hold', 'completed');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    await client.query(`
      DO $$ BEGIN
        CREATE TYPE task_priority AS ENUM ('low', 'medium', 'high', 'urgent');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    await client.query(`
      DO $$ BEGIN
        CREATE TYPE task_status AS ENUM ('backlog', 'todo', 'in_progress', 'review', 'done');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    await client.query(`
      DO $$ BEGIN
        CREATE TYPE finance_expense_status AS ENUM ('draft', 'pending', 'approved', 'rejected', 'paid');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    await client.query(`
      DO $$ BEGIN
        CREATE TYPE finance_doc_type AS ENUM ('quote', 'order', 'invoice');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    await client.query(`
      DO $$ BEGIN
        CREATE TYPE finance_doc_status AS ENUM (
          'draft', 'sent', 'accepted', 'declined', 'invoiced',
          'partial', 'paid', 'void', 'overdue'
        );
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);

    // Ensure client role exists on user_role enum (idempotent)
    await client.query(`
      DO $$ BEGIN
        ALTER TYPE user_role ADD VALUE 'client';
      EXCEPTION
        WHEN duplicate_object THEN NULL;
        WHEN undefined_object THEN NULL;
      END $$;
    `);

    // Client portal: per-task visibility flag
    await client.query(`
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS client_visible BOOLEAN NOT NULL DEFAULT true;
    `);

    // Core tables (idempotent)
    await client.query(`
      CREATE TABLE IF NOT EXISTS workspace_settings (
        id SERIAL PRIMARY KEY,
        company_name TEXT NOT NULL DEFAULT 'Meridian Corp',
        require_invite BOOLEAN NOT NULL DEFAULT false,
        allowed_domains JSONB NOT NULL DEFAULT '[]'::jsonb,
        departments JSONB NOT NULL DEFAULT '["IT","Product","Design","Operations","Marketing","Finance","Leadership"]'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS profiles (
        id SERIAL PRIMARY KEY,
        uid TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL DEFAULT '',
        avatar_url TEXT,
        department TEXT NOT NULL DEFAULT 'IT',
        role user_role NOT NULL DEFAULT 'member',
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS invitations (
        id SERIAL PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        role user_role NOT NULL DEFAULT 'member',
        department TEXT NOT NULL DEFAULT 'IT',
        invited_by_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
        accepted_at TIMESTAMPTZ,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS projects (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        department TEXT NOT NULL DEFAULT 'General',
        status project_status NOT NULL DEFAULT 'active',
        is_archived BOOLEAN NOT NULL DEFAULT false,
        archived_at TIMESTAMPTZ,
        start_date TEXT,
        end_date TEXT,
        created_by_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
        budget_amount_cents INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      ALTER TABLE projects ADD COLUMN IF NOT EXISTS budget_amount_cents INTEGER;
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS project_members (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        project_role TEXT NOT NULL DEFAULT 'contributor',
        assigned_by_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (project_id, user_id)
      );
    `);

    await client.query(`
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
        is_milestone BOOLEAN NOT NULL DEFAULT false,
        completed_at TIMESTAMPTZ,
        deleted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS client_visible BOOLEAN NOT NULL DEFAULT true;
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS subtasks (
        id SERIAL PRIMARY KEY,
        task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        is_completed BOOLEAN NOT NULL DEFAULT false,
        position INTEGER NOT NULL DEFAULT 0,
        assignee_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS task_attachments (
        id SERIAL PRIMARY KEY,
        task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        uploaded_by_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        file_name TEXT NOT NULL,
        storage_name TEXT NOT NULL UNIQUE,
        file_size INTEGER NOT NULL,
        mime_type TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS task_comments (
        id SERIAL PRIMARY KEY,
        task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        author_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        body TEXT NOT NULL,
        mentioned_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS activity_logs (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        task_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
        actor_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
        action TEXT NOT NULL,
        changes JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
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
        approved_at TIMESTAMPTZ,
        deleted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS finance_clients (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT,
        phone TEXT,
        company TEXT,
        billing_address TEXT,
        notes TEXT,
        created_by_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
        deleted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      ALTER TABLE projects ADD COLUMN IF NOT EXISTS primary_client_id INTEGER
        REFERENCES finance_clients(id) ON DELETE SET NULL;
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_projects_primary_client
        ON projects(primary_client_id)
        WHERE primary_client_id IS NOT NULL;
    `);

    await client.query(`
      ALTER TABLE profiles ADD COLUMN IF NOT EXISTS client_id INTEGER
        REFERENCES finance_clients(id) ON DELETE SET NULL;
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_profiles_client
        ON profiles(client_id)
        WHERE client_id IS NOT NULL;
    `);
    await client.query(`
      ALTER TABLE invitations ADD COLUMN IF NOT EXISTS client_id INTEGER
        REFERENCES finance_clients(id) ON DELETE SET NULL;
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS finance_documents (
        id SERIAL PRIMARY KEY,
        doc_type finance_doc_type NOT NULL DEFAULT 'invoice',
        doc_number TEXT NOT NULL,
        client_id INTEGER NOT NULL REFERENCES finance_clients(id) ON DELETE RESTRICT,
        project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
        status finance_doc_status NOT NULL DEFAULT 'draft',
        issue_date TEXT NOT NULL,
        due_date TEXT,
        currency TEXT NOT NULL DEFAULT 'SZL',
        tax_rate_bps INTEGER NOT NULL DEFAULT 0,
        notes TEXT,
        terms TEXT,
        subtotal_cents INTEGER NOT NULL DEFAULT 0,
        tax_cents INTEGER NOT NULL DEFAULT 0,
        total_cents INTEGER NOT NULL DEFAULT 0,
        amount_paid_cents INTEGER NOT NULL DEFAULT 0,
        source_document_id INTEGER REFERENCES finance_documents(id) ON DELETE SET NULL,
        created_by_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
        deleted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (doc_type, doc_number)
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS finance_line_items (
        id SERIAL PRIMARY KEY,
        document_id INTEGER NOT NULL REFERENCES finance_documents(id) ON DELETE CASCADE,
        position INTEGER NOT NULL DEFAULT 0,
        description TEXT NOT NULL,
        quantity NUMERIC(12, 4) NOT NULL DEFAULT 1,
        unit_price_cents INTEGER NOT NULL DEFAULT 0,
        amount_cents INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS finance_payments (
        id SERIAL PRIMARY KEY,
        document_id INTEGER NOT NULL REFERENCES finance_documents(id) ON DELETE CASCADE,
        amount_cents INTEGER NOT NULL,
        currency TEXT NOT NULL DEFAULT 'SZL',
        paid_on TEXT NOT NULL,
        method TEXT NOT NULL DEFAULT 'bank',
        reference TEXT,
        notes TEXT,
        recorded_by_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
        deleted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`CREATE INDEX IF NOT EXISTS idx_finance_docs_client ON finance_documents(client_id) WHERE deleted_at IS NULL;`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_finance_docs_status ON finance_documents(status) WHERE deleted_at IS NULL;`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_finance_docs_type ON finance_documents(doc_type) WHERE deleted_at IS NULL;`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_finance_payments_doc ON finance_payments(document_id) WHERE deleted_at IS NULL;`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_finance_expenses_project ON finance_expenses(project_id) WHERE deleted_at IS NULL;`);

    // Delivery upgrades: scheduling, blockers, client updates, risks, decisions, docs, watchers
    await client.query(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS start_date TEXT;`);
    await client.query(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS blocked_by_task_id INTEGER;`);
    await client.query(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN NOT NULL DEFAULT false;`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS project_updates (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        author_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        body TEXT NOT NULL DEFAULT '',
        is_published BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_project_updates_project ON project_updates(project_id);`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS project_risks (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT,
        severity TEXT NOT NULL DEFAULT 'medium',
        status TEXT NOT NULL DEFAULT 'open',
        owner_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
        created_by_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS project_decisions (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        body TEXT NOT NULL DEFAULT '',
        decided_on TEXT NOT NULL,
        decided_by_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS project_documents (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT,
        file_name TEXT NOT NULL,
        storage_name TEXT NOT NULL UNIQUE,
        file_size INTEGER NOT NULL DEFAULT 0,
        mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
        client_share BOOLEAN NOT NULL DEFAULT false,
        uploaded_by_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS task_watchers (
        id SERIAL PRIMARY KEY,
        task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (task_id, user_id)
      );
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS ai_plan_baselines (
        id SERIAL PRIMARY KEY,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        created_by_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
        goal TEXT,
        plan_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        accepted BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query('COMMIT');
    bootstrapped = true;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function ensureDatabaseSchema(): Promise<void> {
  if (bootstrapped) return;
  if (!bootstrapPromise) {
    bootstrapPromise = runBootstrap().catch((err) => {
      bootstrapPromise = null;
      throw err;
    });
  }
  await bootstrapPromise;
}
