import express from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  canUserAccessProject,
  createAttachmentRecord,
  createCommentRecord,
  createInvitationRecord,
  createProjectRecord,
  createSubtaskRecord,
  createTaskRecord,
  deleteAttachmentRecord,
  deleteCommentRecord,
  deleteInvitationRecord,
  deleteProjectRecord,
  deleteSubtaskRecord,
  deleteTaskRecord,
  getAttachmentById,
  getDashboardSummary,
  getOrInitWorkspaceSettings,
  getProjectById,
  getTaskById,
  listActivityLogsForTask,
  listAllProfiles,
  listAttachmentsForTask,
  listCommentsForTask,
  listInvitationsRecord,
  listProjectsForUser,
  listSubtasksForTask,
  listTasksForProject,
  listTasksForUser,
  setProjectMembersRecord,
  updateProfileRecord,
  updateProjectRecord,
  updateSubtaskRecord,
  updateTaskRecord,
  updateWorkspaceSettingsRecord,
} from '../db/repository.ts';
import {
  aiCommitPlanSchema,
  aiProjectPlanRequestSchema,
  createCommentSchema,
  createInvitationSchema,
  createProjectSchema,
  createSubtaskSchema,
  createTaskSchema,
  updateProjectMembersSchema,
  updateProjectSchema,
  updateSubtaskSchema,
  updateTaskSchema,
  updateTeamMemberSchema,
  updateWorkspaceSettingsSchema,
} from '../lib/validations.ts';
import {
  type AuthRequest,
  requireAdmin,
  requireAuth,
  requireManagerOrAdmin,
} from '../middleware/auth.ts';
import {
  generateExecutiveBrief,
  generateMyFocusPlan,
  generateProjectTaskPlan,
  generateTaskBreakdown,
} from '../lib/ai.ts';
import {
  deleteAttachmentObject,
  readAttachmentBuffer,
  saveAttachmentBuffer,
} from '../lib/storage.ts';
import type { RealtimeEvent } from '../types/domain.ts';
import { logger } from '../lib/logger.ts';
import {
  requestId,
  requestLogger,
  securityHeaders,
  type RequestWithId,
} from '../middleware/security.ts';

const BLOCKED_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.msi',
  '.dll',
  '.html',
  '.htm',
  '.svg',
  '.js',
  '.mjs',
]);

function parseId(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function createApiApp(options?: {
  onBroadcast?: (event: RealtimeEvent) => Promise<void> | void;
}) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security & observability baseline
  app.use(securityHeaders);
  app.use(requestId);
  app.use(requestLogger);
  app.use(express.json({ limit: '2mb' }));

  const broadcast = (event: RealtimeEvent) => {
    if (options?.onBroadcast) {
      void options.onBroadcast(event);
    }
  };

  // Vercel Serverless Functions enforce a ~4.5 MB request body limit
  const maxFileBytes = process.env.VERCEL ? 4 * 1024 * 1024 : 10 * 1024 * 1024;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxFileBytes },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (BLOCKED_EXTENSIONS.has(ext)) {
        cb(new Error('This file type is blocked for security reasons.'));
        return;
      }
      cb(null, true);
    },
  });

  // Health check for Vercel / Supabase uptime probes
  app.get('/api/health', async (_req, res) => {
    try {
      await db.execute(sql`SELECT 1`);
      res.json({
        ok: true,
        service: 'sm3-flow',
        version: '1.0.0',
        runtime: process.env.VERCEL ? 'vercel' : 'node',
        realtimeMode: process.env.VERCEL ? 'polling' : 'websocket',
        timestamp: new Date().toISOString(),
      });
    } catch (error: unknown) {
      logger.error('health_check_failed', {
        error: error instanceof Error ? error.message : 'unknown',
      });
      res.status(503).json({ ok: false, error: 'Database connection unavailable' });
    }
  });

  // Current user & workspace bootstrap
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const settings = await getOrInitWorkspaceSettings();
      res.json({
        profile: req.profile,
        workspace: settings,
        realtimeMode: process.env.VERCEL ? 'polling' : 'websocket',
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load profile';
      res.status(500).json({ error: message });
    }
  });

  // Update own profile name / department (role protected on server)
  app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = updateTeamMemberSchema
        .pick({ fullName: true, department: true })
        .safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile payload' });
        return;
      }
      const updated = await updateProfileRecord(req.profile!.id, parsed.data);
      res.json({ profile: updated });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update profile';
      res.status(500).json({ error: message });
    }
  });

  // Dashboard analytics
  app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res) => {
    try {
      const summary = await getDashboardSummary(req.profile!);
      res.json(summary);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load dashboard';
      res.status(500).json({ error: message });
    }
  });

  // SM3 Intelligence: Executive Brief
  app.post('/api/ai/executive-brief', requireAuth, async (req: AuthRequest, res) => {
    try {
      const summary = await getDashboardSummary(req.profile!);
      const brief = await generateExecutiveBrief(summary, req.profile!);
      res.json({ brief });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to generate executive brief';
      res.status(500).json({ error: message });
    }
  });

  // SM3 Intelligence: Personal Daily Focus Plan
  app.post('/api/ai/my-focus', requireAuth, async (req: AuthRequest, res) => {
    try {
      const tasks = await listTasksForUser(req.profile!);
      const focus = await generateMyFocusPlan(tasks, req.profile!);
      res.json({ focus });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to generate focus plan';
      res.status(500).json({ error: message });
    }
  });

  // Team directory (accessible to all active company users for @mentions and assignees)
  app.get('/api/team', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const members = await listAllProfiles();
      res.json({ members });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load team directory';
      res.status(500).json({ error: message });
    }
  });

  // Admin: update member role, department, or active status
  app.patch('/api/team/:userId', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const userId = parseId(req.params.userId);
    if (!userId) {
      res.status(400).json({ error: 'Invalid user ID' });
      return;
    }

    const parsed = updateTeamMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload' });
      return;
    }

    if (userId === req.profile!.id && parsed.data.isActive === false) {
      res.status(400).json({ error: 'You cannot deactivate your own administrator account.' });
      return;
    }

    try {
      const updated = await updateProfileRecord(userId, parsed.data);
      if (!updated) {
        res.status(404).json({ error: 'Team member not found' });
        return;
      }
      res.json({ member: updated });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update team member';
      res.status(500).json({ error: message });
    }
  });

  // Admin: invitations & workspace access policy
  app.get('/api/invitations', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
    try {
      const [invites, settings] = await Promise.all([
        listInvitationsRecord(),
        getOrInitWorkspaceSettings(),
      ]);
      res.json({ invitations: invites, settings });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load invitations';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/invitations', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const parsed = createInvitationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid invitation' });
      return;
    }

    try {
      const invitation = await createInvitationRecord(req.profile!.id, parsed.data);
      res.status(201).json({ invitation });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to create invitation';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/invitations/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid invitation ID' });
      return;
    }
    try {
      const removed = await deleteInvitationRecord(id);
      if (!removed) {
        res.status(404).json({ error: 'Invitation not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to revoke invitation';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/workspace-settings', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const parsed = updateWorkspaceSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid settings' });
      return;
    }
    try {
      const settings = await updateWorkspaceSettingsRecord(parsed.data);
      res.json({ settings });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update settings';
      res.status(500).json({ error: message });
    }
  });

  // Projects CRUD
  app.get('/api/projects', requireAuth, async (req: AuthRequest, res) => {
    try {
      const projects = await listProjectsForUser(req.profile!);
      res.json({ projects });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load projects';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/projects', requireAuth, requireManagerOrAdmin, async (req: AuthRequest, res) => {
    const parsed = createProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid project payload' });
      return;
    }
    try {
      const project = await createProjectRecord(req.profile!.id, parsed.data);
      res.status(201).json({ project });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to create project';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/projects/:projectId', requireAuth, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project ID' });
      return;
    }
    try {
      const allowed = await canUserAccessProject(req.profile!, projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden: You do not have access to this project' });
        return;
      }
      const project = await getProjectById(projectId);
      if (!project) {
        res.status(404).json({ error: 'Project not found' });
        return;
      }
      res.json({ project });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load project';
      res.status(500).json({ error: message });
    }
  });

  // CONTINUED IN NEXT COMMIT - partial restore of core routes
  // The remaining routes (project update/members/delete, tasks, AI plan, subtasks, comments, attachments)
  // will be restored in the immediate follow-up commit to stay within payload limits.

  // Multer error handler
  app.use(
    (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (err instanceof multer.MulterError) {
        const msg =
          err.code === 'LIMIT_FILE_SIZE'
            ? `File exceeds maximum size (${process.env.VERCEL ? '4 MB' : '10 MB'}).`
            : err.message;
        res.status(400).json({ error: msg });
        return;
      }
      if (err instanceof Error && err.message.includes('file type is blocked')) {
        res.status(400).json({ error: err.message });
        return;
      }
      next(err);
    },
  );

  // Global error handler — never leak stack traces in production
  app.use(
    (err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
      const requestIdHeader = (req as RequestWithId).requestId;
      const message = err instanceof Error ? err.message : 'Internal server error';
      logger.error('unhandled_error', {
        requestId: requestIdHeader,
        path: req.path,
        method: req.method,
        error: message,
        stack: process.env.NODE_ENV === 'production' ? undefined : (err instanceof Error ? err.stack : undefined),
      });
      if (res.headersSent) return;
      res.status(500).json({
        error: process.env.NODE_ENV === 'production' ? 'Internal server error' : message,
        requestId: requestIdHeader,
      });
    },
  );

  return app;
}
