/**
 * API route module for SM3 Flow.
 */
import type { Express, RequestHandler } from 'express';
import {
  canUserAccessProject,
  createAttachmentRecord,
  createCommentRecord,
  createSubtaskRecord,
  createTaskRecord,
  deleteAttachmentRecord,
  deleteCommentRecord,
  deleteProjectRecord,
  deleteSubtaskRecord,
  deleteTaskRecord,
  getAttachmentById,
  getProjectById,
  getTaskById,
  listActivityLogsForTask,
  listAttachmentsForTask,
  listCommentsForTask,
  listSubtasksForTask,
  listTasksForProject,
  setProjectMembersRecord,
  updateProjectRecord,
  updateSubtaskRecord,
  updateTaskRecord,
} from '../db/repository.ts';
import {
  aiCommitPlanSchema,
  aiProjectPlanRequestSchema,
  createCommentSchema,
  createSubtaskSchema,
  createTaskSchema,
  updateProjectMembersSchema,
  updateProjectSchema,
  updateSubtaskSchema,
  updateTaskSchema,
} from '../lib/validations.ts';
import {
  type AuthRequest,
  requireAdmin,
  requireAuth,
  requireManagerOrAdmin,
} from '../middleware/auth.ts';
import {
  generateProjectTaskPlan,
  generateTaskBreakdown,
} from '../lib/ai.ts';
import {
  deleteAttachmentObject,
  readAttachmentBuffer,
  saveAttachmentBuffer,
} from '../lib/storage.ts';
import type { RealtimeEvent } from '../types/domain.ts';

export type RouteDeps = {
  broadcast: (event: RealtimeEvent) => void;
  upload: RequestHandler;
  parseId: (raw: string | undefined) => number | null;
};

export function registerProjectMutationRoutes(app: Express, deps: RouteDeps): void {
  const { broadcast, upload, parseId } = deps;

  app.patch(
    '/api/projects/:projectId',
    requireAuth,
    requireManagerOrAdmin,
    async (req: AuthRequest, res) => {
      const projectId = parseId(req.params.projectId);
      if (!projectId) {
        res.status(400).json({ error: 'Invalid project ID' });
        return;
      }
      const parsed = updateProjectSchema.safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json({ error: parsed.error.issues[0]?.message ?? 'Invalid project payload' });
        return;
      }
      try {
        const updated = await updateProjectRecord(projectId, req.profile!.id, parsed.data);
        if (!updated) {
          res.status(404).json({ error: 'Project not found' });
          return;
        }
        broadcast({ type: 'project:updated', projectId });
        res.json({ project: updated });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to update project';
        res.status(500).json({ error: message });
      }
    },
  );

  app.put(
    '/api/projects/:projectId/members',
    requireAuth,
    requireManagerOrAdmin,
    async (req: AuthRequest, res) => {
      const projectId = parseId(req.params.projectId);
      if (!projectId) {
        res.status(400).json({ error: 'Invalid project ID' });
        return;
      }
      const parsed = updateProjectMembersSchema.safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json({ error: parsed.error.issues[0]?.message ?? 'Invalid member payload' });
        return;
      }
      try {
        const updated = await setProjectMembersRecord(
          projectId,
          req.profile!.id,
          parsed.data.members,
        );
        if (!updated) {
          res.status(404).json({ error: 'Project not found' });
          return;
        }
        broadcast({ type: 'project:updated', projectId });
        res.json({ project: updated });
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Failed to update project members';
        res.status(500).json({ error: message });
      }
    },
  );

  app.delete('/api/projects/:projectId', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project ID' });
      return;
    }
    try {
      const deleted = await deleteProjectRecord(projectId);
      if (!deleted) {
        res.status(404).json({ error: 'Project not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete project';
      res.status(500).json({ error: message });
    }
  });

}
