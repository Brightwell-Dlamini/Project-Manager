/**
 * In-app notifications (assignment, mentions, watchers, client updates).
 */
import { sql } from 'drizzle-orm';
import { db, describeDatabaseError } from './index.ts';
import { ensureDatabaseSchema } from './schemaBootstrap.ts';
import { listTaskWatchers } from './repoDelivery.ts';

export type AppNotification = {
  id: number;
  userId: number;
  type: string;
  title: string;
  body: string;
  taskId: number | null;
  projectId: number | null;
  isRead: boolean;
  createdAt: string;
};

async function ensureNotificationsTable(): Promise<void> {
  await ensureDatabaseSchema();
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      type TEXT NOT NULL DEFAULT 'info',
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
      project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS notifications_user_created_idx
      ON notifications (user_id, created_at DESC)
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS notifications_user_unread_idx
      ON notifications (user_id) WHERE is_read = FALSE
  `);
}

export async function createNotification(input: {
  userId: number;
  type: string;
  title: string;
  body: string;
  taskId?: number | null;
  projectId?: number | null;
}): Promise<void> {
  try {
    await ensureNotificationsTable();
    await db.execute(sql`
      INSERT INTO notifications (user_id, type, title, body, task_id, project_id)
      VALUES (
        ${input.userId},
        ${input.type},
        ${input.title},
        ${input.body},
        ${input.taskId ?? null},
        ${input.projectId ?? null}
      )
    `);
  } catch (error) {
    console.warn('createNotification failed:', describeDatabaseError(error));
  }
}

/**
 * Notify watchers (and optionally extra user ids) about a task event.
 * Skips the actor and de-duplicates recipients.
 */
export async function notifyTaskAudience(input: {
  taskId: number;
  projectId: number;
  actorUserId: number;
  type: string;
  title: string;
  body: string;
  extraUserIds?: number[];
}): Promise<void> {
  try {
    const watchers = await listTaskWatchers(input.taskId);
    const ids = new Set<number>();
    for (const w of watchers) {
      if (w.userId !== input.actorUserId) ids.add(w.userId);
    }
    for (const id of input.extraUserIds ?? []) {
      if (id && id !== input.actorUserId) ids.add(id);
    }
    await Promise.all(
      [...ids].map((userId) =>
        createNotification({
          userId,
          type: input.type,
          title: input.title,
          body: input.body,
          taskId: input.taskId,
          projectId: input.projectId,
        }),
      ),
    );
  } catch (error) {
    console.warn('notifyTaskAudience failed:', describeDatabaseError(error));
  }
}

export async function listNotificationsForUser(
  userId: number,
  limit = 30,
): Promise<AppNotification[]> {
  await ensureNotificationsTable();
  const result = await db.execute(sql`
    SELECT id, user_id, type, title, body, task_id, project_id, is_read, created_at
    FROM notifications
    WHERE user_id = ${userId}
    ORDER BY created_at DESC
    LIMIT ${limit}
  `);
  const rows = (result as unknown as { rows?: Array<Record<string, unknown>> }).rows
    ?? (Array.isArray(result) ? (result as Array<Record<string, unknown>>) : []);

  return rows.map((row) => ({
    id: Number(row.id),
    userId: Number(row.user_id),
    type: String(row.type),
    title: String(row.title),
    body: String(row.body ?? ''),
    taskId: row.task_id == null ? null : Number(row.task_id),
    projectId: row.project_id == null ? null : Number(row.project_id),
    isRead: Boolean(row.is_read),
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at ?? new Date().toISOString()),
  }));
}

/** Accurate unread count (not limited to the last page). */
export async function countUnreadNotifications(userId: number): Promise<number> {
  await ensureNotificationsTable();
  const result = await db.execute(sql`
    SELECT COUNT(*)::int AS cnt
    FROM notifications
    WHERE user_id = ${userId} AND is_read = FALSE
  `);
  const rows = (result as unknown as { rows?: Array<Record<string, unknown>> }).rows
    ?? (Array.isArray(result) ? (result as Array<Record<string, unknown>>) : []);
  return Number(rows[0]?.cnt ?? 0);
}

export async function markNotificationRead(userId: number, id: number): Promise<boolean> {
  await ensureNotificationsTable();
  const result = await db.execute(sql`
    UPDATE notifications
    SET is_read = TRUE
    WHERE id = ${id} AND user_id = ${userId}
    RETURNING id
  `);
  const rows = (result as unknown as { rows?: unknown[] }).rows
    ?? (Array.isArray(result) ? result : []);
  return rows.length > 0;
}

export async function markAllNotificationsRead(userId: number): Promise<void> {
  await ensureNotificationsTable();
  await db.execute(sql`
    UPDATE notifications SET is_read = TRUE WHERE user_id = ${userId} AND is_read = FALSE
  `);
}

/** Notify all client-role contacts of the project's primary client org. Returns recipient count. */
export async function notifyClientOrgContacts(input: {
  projectId: number;
  type: string;
  title: string;
  body: string;
  actorUserId?: number;
}): Promise<number> {
  try {
    await ensureNotificationsTable();
    const result = await db.execute(sql`
      SELECT p.id AS user_id
      FROM profiles p
      INNER JOIN projects pr ON pr.primary_client_id = p.client_id
      WHERE pr.id = ${input.projectId}
        AND p.role = 'client'
        AND p.is_active = TRUE
        AND p.client_id IS NOT NULL
    `);
    const rows = (result as unknown as { rows?: Array<Record<string, unknown>> }).rows
      ?? (Array.isArray(result) ? (result as Array<Record<string, unknown>>) : []);
    const ids = rows
      .map((r) => Number(r.user_id))
      .filter((id) => id && id !== input.actorUserId);
    await Promise.all(
      ids.map((userId) =>
        createNotification({
          userId,
          type: input.type,
          title: input.title,
          body: input.body,
          projectId: input.projectId,
        }),
      ),
    );
    return ids.length;
  } catch (error) {
    console.warn('notifyClientOrgContacts failed:', describeDatabaseError(error));
    return 0;
  }
}
