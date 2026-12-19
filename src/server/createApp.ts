/**
 * Express application factory for SM3 Flow API.
 */
import express from 'express';
import type { Express } from 'express';
import {
  listAllProfiles,
  listProjectsForUser,
  getProjectById,
  createProjectRecord,
  updateProjectRecord,
  getOrInitWorkspaceSettings,
  createInvitationRecord,
  listInvitations,
  deleteInvitationRecord,
  updateProfileRecord,
  getDashboardSummary,
  updateWorkspaceSettingsRecord,
} from '../db/repository.ts';
import {
  createInvitationSchema,
  createProjectSchema,
  updateProfileRoleSchema,
  updateProjectSchema,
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
import { getPublicEnv } from '../lib/env.ts';
import { securityHeaders, requestId, requestLogger } from '../middleware/security.ts';
import { registerFinanceRoutes } from './financeRoutes.ts';
import { registerTaskCoreRoutes } from './taskCoreRoutes.ts';
import { registerTaskDetailRoutes } from './taskDetailRoutes.ts';
import { registerProjectMutationRoutes } from './projectMutationRoutes.ts';
import { registerAdminRoutes } from './adminRoutes.ts';
import { registerNotificationRoutes } from './notificationRoutes.ts';
import { registerExtendedRoutes } from './extendedRoutes.ts';

function parseId(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}

export function createApp(): Express {
  const app = express();

  app.use(securityHeaders);
  app.use(requestId);
  app.use(requestLogger);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'sm3-flow' });
  });

  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    res.json({ profile: req.profile });
  });

  app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const fullName =
        typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : undefined;
      const department =
        typeof req.body?.department === 'string' ? req.body.department.trim() : undefined;
      const updated = await updateProfileRecord(req.profile!.id, {
        ...(fullName !== undefined ? { fullName } : {}),
        ...(department !== undefined ? { department } : {}),
      });
      res.json({ profile: updated });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update profile';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/dashboard', requireAuth, requireStaff, async (req: AuthRequest, res) => {
    try {
      const summary = await getDashboardSummary(req.profile!);
      res.json(summary);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load dashboard';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/ai/executive-brief', requireAuth, requireStaff, async (req: AuthRequest, res) => {
    try {
      const brief = await generateExecutiveBrief(req.profile!);
      res.json({ brief });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to generate brief';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/ai/my-focus', requireAuth, requireStaff, async (req: AuthRequest, res) => {
    try {
      const plan = await generateMyFocusPlan(req.profile!);
      res.json({ plan });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to generate focus plan';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/team', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (isClient(req.profile)) {
        res.json({ members: [] });
        return;
      }
      const members = await listAllProfiles();
      res.json({ members });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load team directory';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/team/:userId', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    const userId = parseId(req.params.userId);
    if (!userId) {
      res.status(400).json({ error: 'Invalid user id' });
      return;
    }
    const parsed = updateProfileRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payload' });
      return;
    }
    try {
      const profile = await updateProfileRecord(userId, parsed.data);
      res.json({ profile });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update team member';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/invitations', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
    try {
      const invitations = await listInvitations();
      res.json({ invitations });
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
      res.status(400).json({ error: 'Invalid invitation id' });
      return;
    }
    try {
      const ok = await deleteInvitationRecord(id);
      if (!ok) {
        res.status(404).json({ error: 'Invitation not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete invitation';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/workspace-settings', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const settings = await getOrInitWorkspaceSettings();
      res.json({ settings });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load settings';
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
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid project' });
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
      res.status(400).json({ error: 'Invalid project id' });
      return;
    }
    try {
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

  registerFinanceRoutes(app, { parseId });
  registerTaskCoreRoutes(app, { parseId });
  registerTaskDetailRoutes(app, { parseId });
  registerProjectMutationRoutes(app, { parseId });
  registerAdminRoutes(app);
  registerNotificationRoutes(app);
  registerExtendedRoutes(app, { parseId });

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  return app;
}
