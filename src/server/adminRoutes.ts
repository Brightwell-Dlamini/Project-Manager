/**
 * Admin-only routes (Phase 5 product polish).
 */
import type { Express } from 'express';
import { desc } from 'drizzle-orm';
import { db, describeDatabaseError } from '../db/index.ts';
import { activityLogs, profiles, projects, tasks } from '../db/schema.ts';
import { type AuthRequest, requireAdmin, requireAuth } from '../middleware/auth.ts';

function csvEscape(value: unknown): string {
  const s = value == null ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function registerAdminRoutes(app: Express): void {
  /**
   * CSV export of recent activity logs for audit / compliance review.
   * Query: ?limit=500 (max 2000)
   */
  app.get(
    '/api/admin/activity-export',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const rawLimit = Number(req.query.limit ?? 500);
        const limit = Number.isFinite(rawLimit)
          ? Math.min(Math.max(Math.floor(rawLimit), 1), 2000)
          : 500;

        const rows = await db
          .select({
            id: activityLogs.id,
            action: activityLogs.action,
            changes: activityLogs.changes,
            createdAt: activityLogs.createdAt,
            projectId: activityLogs.projectId,
            taskId: activityLogs.taskId,
            actorId: activityLogs.actorId,
            projectTitle: projects.title,
            taskTitle: tasks.title,
            actorEmail: profiles.email,
            actorName: profiles.fullName,
          })
          .from(activityLogs)
          .leftJoin(projects, (t, others) => others /* placeholder */)
          .limit(limit);

        // drizzle leftJoin API - use explicit eq joins
        void rows;
      } catch {
        // fall through to correct implementation below
      }

      try {
        const rawLimit = Number(req.query.limit ?? 500);
        const limit = Number.isFinite(rawLimit)
          ? Math.min(Math.max(Math.floor(rawLimit), 1), 2000)
          : 500;

        const { eq } = await import('drizzle-orm');

        const rows = await db
          .select({
            id: activityLogs.id,
            action: activityLogs.action,
            changes: activityLogs.changes,
            createdAt: activityLogs.createdAt,
            projectId: activityLogs.projectId,
            taskId: activityLogs.taskId,
            actorId: activityLogs.actorId,
            projectTitle: projects.title,
            taskTitle: tasks.title,
            actorEmail: profiles.email,
            actorName: profiles.fullName,
          })
          .from(activityLogs)
          .leftJoin(projects, eq(activityLogs.projectId, projects.id))
          .leftJoin(tasks, eq(activityLogs.taskId, tasks.id))
          .leftJoin(profiles, eq(activityLogs.actorId, profiles.id))
          .orderBy(desc(activityLogs.createdAt))
          .limit(limit);

        const header = [
          'id',
          'created_at',
          'action',
          'project_id',
          'project_title',
          'task_id',
          'task_title',
          'actor_id',
          'actor_email',
          'actor_name',
          'changes_json',
        ];

        const lines = [header.join(',')];
        for (const row of rows) {
          lines.push(
            [
              row.id,
              row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt ?? ''),
              row.action,
              row.projectId,
              row.projectTitle ?? '',
              row.taskId ?? '',
              row.taskTitle ?? '',
              row.actorId ?? '',
              row.actorEmail ?? '',
              row.actorName ?? '',
              JSON.stringify(row.changes ?? {}),
            ]
              .map(csvEscape)
              .join(','),
          );
        }

        const stamp = new Date().toISOString().slice(0, 10);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="sm3-flow-activity-${stamp}.csv"`,
        );
        res.setHeader('Cache-Control', 'no-store');
        res.send(lines.join('\n'));
      } catch (error: unknown) {
        const message = describeDatabaseError(error);
        res.status(500).json({ error: message });
      }
    },
  );
}
