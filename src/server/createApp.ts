import express from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { sql } from 'drizzle-orm';
import { db, describeDatabaseError } from '../db/index.ts';
import { ensureDatabaseSchema } from '../db/schemaBootstrap.ts';
import {
  canUserAccessProject,
  createInvitationRecord,
  createProjectRecord,
  deleteInvitationRecord,
  getDashboardSummary,
  getOrInitWorkspaceSettings,
  getProjectById,
  listAllProfiles,
  listInvitationsRecord,
  listProjectsForUser,
  listTasksForUser,
  updateProfileRecord,
  updateWorkspaceSettingsRecord,
} from '../db/repository.ts';
import {
  createInvitationSchema,
  createProjectSchema,
  updateTeamMemberSchema,
  updateWorkspaceSettingsSchema,
} from '../lib/validations.ts';
import {
  type AuthRequest,
  requireAdmin,
  requireAuth,
  requireManagerOrAdmin,
  requireStaff,
  isClient,
} from '../middleware/auth.ts';
import {
  generateExecutiveBrief,
  generateMyFocusPlan,
} from '../lib/ai.ts';
import { getPublicSupabaseAuthConfig } from '../lib/supabase-admin.ts';
import type { RealtimeEvent } from '../types/domain.ts';
import { logger } from '../lib/logger.ts';
import {
  requestId,
  requestLogger,
  securityHeaders,
  type RequestWithId,
} from '../middleware/security.ts';
import { registerExtendedRoutes } from './extendedRoutes.ts';
import { registerAdminRoutes } from './adminRoutes.ts';
import { registerNotificationRoutes } from './notificationRoutes.ts';
import { registerFinanceRoutes } from './financeRoutes.ts';
import { registerDmRoutes } from './dmRoutes.ts';

const BLOCKED_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.sh', '.ps1', '.msi', '.dll', '.html', '.htm', '.svg', '.js', '.mjs',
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

  app.use(securityHeaders);
  app.use(requestId);
  app.use(requestLogger);
  app.use(express.json({ limit: '2mb' }));

  const broadcast = (event: RealtimeEvent) => {
    if (options?.onBroadcast) void options.onBroadcast(event);
  };

  const maxFileBytes = process.env.VERCEL ? 4 * 1024 * 1024 : 10 * 1024 * 1024;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxFileBytes },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (BLOCKED_EXTENSIONS.has(ext)) {
        cb(new Error('This file type is blocked for security reasons.'));
        return;
      }
      cb(null, true);
    },
  });

  app.get('/api/auth/config', (_req, res) => {
    const { url, anonKey } = getPublicSupabaseAuthConfig();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ configured: Boolean(url && anonKey), url, anonKey });
  });

  app.get('/api/health', async (_req, res) => {
    try {
      await ensureDatabaseSchema();
      await db.execute(sql`SELECT 1`);
      res.json({ ok: true, service: 'sm3-flow', db: 'up' });
    } catch (error: unknown) {
      res.status(503).json({ ok: false, service: 'sm3-flow', db: 'down', error: describeDatabaseError(error) });
    }
  });

  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    res.json({ profile: req.profile });
  });

  app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : undefined;
      const department = typeof req.body?.department === 'string' ? req.body.department.trim() : undefined;
      const updated = await updateProfileRecord(req.profile!.id, {
        ...(fullName !== undefined ? { fullName } : {}),
        ...(department !== undefined ? { department } : {}),
      });
      res.json({ profile: updated });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update profile' });
    }
  });

  app.get('/api/dashboard', requireAuth, requireStaff, async (req: AuthRequest, res) => {
    try {
      res.json(await getDashboardSummary(req.profile!));
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load dashboard' });
    }
  });

  app.post('/api/ai/executive-brief', requireAuth, requireStaff, async (req: AuthRequest, res) => {
    try {
      res.json({ brief: await generateExecutiveBrief(req.profile!) });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to generate brief' });
    }
  });

  app.post('/api/ai/my-focus', requireAuth, requireStaff, async (req: AuthRequest, res) => {
    try {
      res.json({ plan: await generateMyFocusPlan(req.profile!) });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to generate focus plan' });
    }
  });

  app.get('/api/team', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (isClient(req.profile)) {
        res.json({ members: [] });
        return;
      }
      res.json({ members: await listAllProfiles() });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load team directory' });
    }
  });

  app.patch('/api/team/:userId', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const userId = parseId(req.params.userId);
    if (!userId) { res.status(400).json({ error: 'Invalid user id' }); return; }
    const parsed = updateTeamMemberSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payload' }); return; }
    try {
      res.json({ profile: await updateProfileRecord(userId, parsed.data) });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update team member' });
    }
  });

  app.get('/api/invitations', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
    try {
      res.json({ invitations: await listInvitationsRecord() });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load invitations' });
    }
  });

  app.post('/api/invitations', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const parsed = createInvitationSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid invitation' }); return; }
    try {
      res.status(201).json({ invitation: await createInvitationRecord(req.profile!.id, parsed.data) });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create invitation' });
    }
  });

  app.delete('/api/invitations/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) { res.status(400).json({ error: 'Invalid invitation id' }); return; }
    try {
      const ok = await deleteInvitationRecord(id);
      if (!ok) { res.status(404).json({ error: 'Invitation not found' }); return; }
      res.json({ ok: true });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete invitation' });
    }
  });

  app.get('/api/workspace-settings', requireAuth, async (_req: AuthRequest, res) => {
    try {
      res.json({ settings: await getOrInitWorkspaceSettings() });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load settings' });
    }
  });

  app.patch('/api/workspace-settings', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const parsed = updateWorkspaceSettingsSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid settings' }); return; }
    try {
      res.json({ settings: await updateWorkspaceSettingsRecord(parsed.data) });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update settings' });
    }
  });

  app.get('/api/projects', requireAuth, async (req: AuthRequest, res) => {
    try {
      res.json({ projects: await listProjectsForUser(req.profile!) });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load projects' });
    }
  });

  app.post('/api/projects', requireAuth, requireManagerOrAdmin, async (req: AuthRequest, res) => {
    const parsed = createProjectSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid project' }); return; }
    try {
      res.status(201).json({ project: await createProjectRecord(req.profile!.id, parsed.data) });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create project' });
    }
  });

  app.get('/api/projects/:projectId', requireAuth, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) { res.status(400).json({ error: 'Invalid project ID' }); return; }
    try {
      const allowed = await canUserAccessProject(req.profile!, projectId);
      if (!allowed) { res.status(403).json({ error: 'Forbidden: You do not have access to this project' }); return; }
      const project = await getProjectById(projectId);
      if (!project) { res.status(404).json({ error: 'Project not found' }); return; }
      res.json({ project });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load project' });
    }
  });

  registerExtendedRoutes(app, { broadcast, upload: upload.single('file'), parseId });
  registerNotificationRoutes(app);
  registerAdminRoutes(app);
  registerFinanceRoutes(app, { parseId });
  registerDmRoutes(app, { parseId });

  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof multer.MulterError) {
      const msg = err.code === 'LIMIT_FILE_SIZE'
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
  });

  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const requestIdHeader = (req as RequestWithId).requestId;
    const message = err instanceof Error ? err.message : 'Internal server error';
    logger.error('unhandled_error', {
      requestId: requestIdHeader,
      path: req.path,
      method: req.method,
      error: message,
      stack: process.env.NODE_ENV === 'production' ? undefined : err instanceof Error ? err.stack : undefined,
    });
    if (res.headersSent) return;
    res.status(500).json({
      error: process.env.NODE_ENV === 'production' ? 'Internal server error' : message,
      requestId: requestIdHeader,
    });
  });

  return app;
}
