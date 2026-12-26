/**
 * Delivery routes: project updates, risks, decisions, documents,
 * finance strip, delivery summary, task CSV export, watchers, AI baselines.
 */
import type { Express, RequestHandler } from 'express';
import {
  canUserAccessProject,
  getTaskById,
  listTasksForProject,
} from '../db/repository.ts';
import {
  addTaskWatcher,
  createProjectDecisionRecord,
  createProjectDocumentRecord,
  createProjectRiskRecord,
  createProjectUpdateRecord,
  deleteProjectDecisionRecord,
  deleteProjectDocumentRecord,
  deleteProjectRiskRecord,
  deleteProjectUpdateRecord,
  getProjectDeliverySummary,
  getProjectFinanceStrip,
  listAiPlanBaselines,
  listProjectDecisions,
  listProjectDocuments,
  listProjectRisks,
  listProjectUpdates,
  listTaskWatchers,
  removeTaskWatcher,
  saveAiPlanBaseline,
  tasksToCsv,
  updateProjectDocumentShare,
  updateProjectRiskRecord,
  updateProjectUpdateRecord,
} from '../db/repoDelivery.ts';
import {
  createProjectDecisionSchema,
  createProjectDocumentMetaSchema,
  createProjectRiskSchema,
  createProjectUpdateSchema,
  updateProjectRiskSchema,
  updateProjectUpdateSchema,
} from '../lib/validations.ts';
import { notifyClientOrgContacts } from '../db/notifications.ts';
import {
  type AuthRequest,
  isClient,
  rejectClientWrites,
  requireAuth,
  requireManagerOrAdmin,
} from '../middleware/auth.ts';
import type { RealtimeEvent } from '../types/domain.ts';
import crypto from 'node:crypto';
import path from 'node:path';
import {
  deleteAttachmentObject,
  saveAttachmentBuffer,
} from '../lib/storage.ts';

export type DeliveryRouteDeps = {
  broadcast: (event: RealtimeEvent) => void;
  upload: RequestHandler;
  parseId: (raw: string | undefined) => number | null;
};

async function requireProjectAccess(req: AuthRequest, projectId: number): Promise<boolean> {
  return canUserAccessProject(req.profile!, projectId);
}

export function registerDeliveryRoutes(app: Express, deps: DeliveryRouteDeps): void {
  const { parseId, upload } = deps;

  app.get('/api/projects/:projectId/delivery-summary', requireAuth, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) return void res.status(400).json({ error: 'Invalid project ID' });
    try {
      if (!(await requireProjectAccess(req, projectId))) return void res.status(403).json({ error: 'Forbidden' });
      res.json({ summary: await getProjectDeliverySummary(projectId) });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load summary' });
    }
  });

  app.get('/api/projects/:projectId/finance-strip', requireAuth, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) return void res.status(400).json({ error: 'Invalid project ID' });
    try {
      if (!(await requireProjectAccess(req, projectId))) return void res.status(403).json({ error: 'Forbidden' });
      const strip = await getProjectFinanceStrip(projectId);
      if (isClient(req.profile)) {
        return void res.json({
          strip: {
            projectId: strip.projectId,
            invoicedTotalCents: strip.invoicedTotalCents,
            paidTotalCents: strip.paidTotalCents,
            outstandingCents: strip.outstandingCents,
            currency: strip.currency,
            budgetAmountCents: null,
            expenseTotalCents: null,
          },
        });
      }
      res.json({ strip });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load finance strip' });
    }
  });

  app.get('/api/projects/:projectId/updates', requireAuth, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) return void res.status(400).json({ error: 'Invalid project ID' });
    try {
      if (!(await requireProjectAccess(req, projectId))) return void res.status(403).json({ error: 'Forbidden' });
      res.json({ updates: await listProjectUpdates(projectId, { publishedOnly: isClient(req.profile) }) });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load updates' });
    }
  });

  app.post('/api/projects/:projectId/updates', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) return void res.status(400).json({ error: 'Invalid project ID' });
    const parsed = createProjectUpdateSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: parsed.error.issues[0]?.message });
    try {
      if (!(await requireProjectAccess(req, projectId))) return void res.status(403).json({ error: 'Forbidden' });
      const update = await createProjectUpdateRecord(projectId, req.profile!.id, parsed.data);
      let notifiedClients = 0;
      if (update.isPublished) {
        notifiedClients = await notifyClientOrgContacts({
          projectId,
          type: 'project_update',
          title: `Update: ${update.title}`,
          body: update.body?.slice(0, 180) || 'A new project update was published.',
          actorUserId: req.profile!.id,
        });
      }
      res.status(201).json({ update, notifiedClients });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create update' });
    }
  });

  app.patch('/api/project-updates/:id', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return void res.status(400).json({ error: 'Invalid id' });
    const parsed = updateProjectUpdateSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: parsed.error.issues[0]?.message });
    try {
      const update = await updateProjectUpdateRecord(id, parsed.data);
      if (!update) return void res.status(404).json({ error: 'Not found' });
      let notifiedClients = 0;
      if (parsed.data.isPublished === true && update.isPublished) {
        notifiedClients = await notifyClientOrgContacts({
          projectId: update.projectId,
          type: 'project_update',
          title: `Update: ${update.title}`,
          body: update.body?.slice(0, 180) || 'A project update was published.',
          actorUserId: req.profile!.id,
        });
      }
      res.json({ update, notifiedClients });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update' });
    }
  });

  app.delete('/api/project-updates/:id', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return void res.status(400).json({ error: 'Invalid id' });
    try {
      const ok = await deleteProjectUpdateRecord(id);
      if (!ok) return void res.status(404).json({ error: 'Not found' });
      res.json({ ok: true });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete' });
    }
  });

  app.get('/api/projects/:projectId/risks', requireAuth, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) return void res.status(400).json({ error: 'Invalid project ID' });
    try {
      if (!(await requireProjectAccess(req, projectId))) return void res.status(403).json({ error: 'Forbidden' });
      const risks = await listProjectRisks(projectId);
      // Clients see open high/critical risks only — transparency without internal noise
      if (isClient(req.profile)) {
        return void res.json({
          risks: risks.filter(
            (r) =>
              r.status !== 'closed' &&
              (r.severity === 'high' || r.severity === 'critical'),
          ),
        });
      }
      res.json({ risks });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load risks' });
    }
  });

  app.post('/api/projects/:projectId/risks', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) return void res.status(400).json({ error: 'Invalid project ID' });
    const parsed = createProjectRiskSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: parsed.error.issues[0]?.message });
    try {
      if (!(await requireProjectAccess(req, projectId))) return void res.status(403).json({ error: 'Forbidden' });
      const risk = await createProjectRiskRecord(projectId, req.profile!.id, parsed.data);
      if (risk.severity === 'high' || risk.severity === 'critical') {
        void notifyClientOrgContacts({
          projectId,
          type: 'risk',
          title: `${risk.severity === 'critical' ? 'Critical' : 'High'} risk logged`,
          body: risk.title,
          actorUserId: req.profile!.id,
        });
      }
      res.status(201).json({ risk });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create risk' });
    }
  });

  app.patch('/api/project-risks/:id', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return void res.status(400).json({ error: 'Invalid id' });
    const parsed = updateProjectRiskSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: parsed.error.issues[0]?.message });
    try {
      const risk = await updateProjectRiskRecord(id, parsed.data);
      if (!risk) return void res.status(404).json({ error: 'Not found' });
      res.json({ risk });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update risk' });
    }
  });

  app.delete('/api/project-risks/:id', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return void res.status(400).json({ error: 'Invalid id' });
    try {
      const ok = await deleteProjectRiskRecord(id);
      if (!ok) return void res.status(404).json({ error: 'Not found' });
      res.json({ ok: true });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete risk' });
    }
  });

  app.get('/api/projects/:projectId/decisions', requireAuth, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) return void res.status(400).json({ error: 'Invalid project ID' });
    try {
      if (!(await requireProjectAccess(req, projectId))) return void res.status(403).json({ error: 'Forbidden' });
      res.json({ decisions: await listProjectDecisions(projectId) });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load decisions' });
    }
  });

  app.post('/api/projects/:projectId/decisions', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) return void res.status(400).json({ error: 'Invalid project ID' });
    const parsed = createProjectDecisionSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: parsed.error.issues[0]?.message });
    try {
      if (!(await requireProjectAccess(req, projectId))) return void res.status(403).json({ error: 'Forbidden' });
      const decision = await createProjectDecisionRecord(projectId, req.profile!.id, parsed.data);
      res.status(201).json({ decision });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create decision' });
    }
  });

  app.delete('/api/project-decisions/:id', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return void res.status(400).json({ error: 'Invalid id' });
    try {
      const ok = await deleteProjectDecisionRecord(id);
      if (!ok) return void res.status(404).json({ error: 'Not found' });
      res.json({ ok: true });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete' });
    }
  });

  app.get('/api/projects/:projectId/documents', requireAuth, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) return void res.status(400).json({ error: 'Invalid project ID' });
    try {
      if (!(await requireProjectAccess(req, projectId))) return void res.status(403).json({ error: 'Forbidden' });
      res.json({ documents: await listProjectDocuments(projectId, { clientShareOnly: isClient(req.profile) }) });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load documents' });
    }
  });

  app.post('/api/projects/:projectId/documents', requireAuth, rejectClientWrites, upload, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) return void res.status(400).json({ error: 'Invalid project ID' });
    const file = (req as AuthRequest & { file?: Express.Multer.File }).file;
    if (!file) return void res.status(400).json({ error: 'No file uploaded' });
    const meta = createProjectDocumentMetaSchema.safeParse({
      title: req.body?.title || file.originalname,
      description: req.body?.description,
      clientShare: req.body?.clientShare === 'true' || req.body?.clientShare === true,
    });
    if (!meta.success) return void res.status(400).json({ error: meta.error.issues[0]?.message });
    try {
      if (!(await requireProjectAccess(req, projectId))) return void res.status(403).json({ error: 'Forbidden' });
      const storageName = `projects/${projectId}/docs/${crypto.randomUUID()}${path.extname(file.originalname || '')}`;
      await saveAttachmentBuffer(storageName, file.buffer, file.mimetype);
      const document = await createProjectDocumentRecord({
        projectId,
        title: meta.data.title,
        description: meta.data.description ?? null,
        fileName: file.originalname || 'file',
        storageName,
        fileSize: file.size,
        mimeType: file.mimetype || 'application/octet-stream',
        clientShare: meta.data.clientShare,
        uploadedById: req.profile!.id,
      });
      res.status(201).json({ document });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to upload document' });
    }
  });

  app.patch('/api/project-documents/:id/share', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return void res.status(400).json({ error: 'Invalid id' });
    try {
      const document = await updateProjectDocumentShare(id, Boolean(req.body?.clientShare));
      if (!document) return void res.status(404).json({ error: 'Not found' });
      res.json({ document });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update share' });
    }
  });

  app.delete('/api/project-documents/:id', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return void res.status(404).json({ error: 'Not found' });
    try {
      const document = await deleteProjectDocumentRecord(id);
      if (!document) return void res.status(404).json({ error: 'Not found' });
      try {
        await deleteAttachmentObject(document.storageName);
      } catch {
        /* ignore */
      }
      res.json({ ok: true });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete document' });
    }
  });

  app.get('/api/tasks/:taskId/watchers', requireAuth, async (req: AuthRequest, res) => {
    const taskId = parseId(req.params.taskId);
    if (!taskId) return void res.status(400).json({ error: 'Invalid task ID' });
    try {
      const task = await getTaskById(taskId);
      if (!task) return void res.status(404).json({ error: 'Task not found' });
      if (!(await requireProjectAccess(req, task.projectId))) return void res.status(403).json({ error: 'Forbidden' });
      res.json({ watchers: await listTaskWatchers(taskId) });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load watchers' });
    }
  });

  app.post('/api/tasks/:taskId/watchers', requireAuth, async (req: AuthRequest, res) => {
    const taskId = parseId(req.params.taskId);
    if (!taskId) return void res.status(400).json({ error: 'Invalid task ID' });
    try {
      const task = await getTaskById(taskId);
      if (!task) return void res.status(404).json({ error: 'Task not found' });
      if (!(await requireProjectAccess(req, task.projectId))) return void res.status(403).json({ error: 'Forbidden' });
      res.status(201).json({ watcher: await addTaskWatcher(taskId, req.profile!.id) });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to watch task' });
    }
  });

  app.delete('/api/tasks/:taskId/watchers/me', requireAuth, async (req: AuthRequest, res) => {
    const taskId = parseId(req.params.taskId);
    if (!taskId) return void res.status(400).json({ error: 'Invalid task ID' });
    try {
      await removeTaskWatcher(taskId, req.profile!.id);
      res.json({ ok: true });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to unwatch' });
    }
  });

  app.get('/api/projects/:projectId/tasks.csv', requireAuth, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) return void res.status(400).json({ error: 'Invalid project ID' });
    try {
      if (!(await requireProjectAccess(req, projectId))) return void res.status(403).json({ error: 'Forbidden' });
      if (isClient(req.profile)) return void res.status(403).json({ error: 'Forbidden' });
      const csv = tasksToCsv(await listTasksForProject(projectId));
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="project-${projectId}-tasks.csv"`);
      res.send(csv);
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to export' });
    }
  });

  app.get('/api/projects/:projectId/ai-baselines', requireAuth, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) return void res.status(400).json({ error: 'Invalid project ID' });
    try {
      if (!(await requireProjectAccess(req, projectId))) return void res.status(403).json({ error: 'Forbidden' });
      if (isClient(req.profile)) return void res.status(403).json({ error: 'Forbidden' });
      res.json({ baselines: await listAiPlanBaselines(projectId) });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load baselines' });
    }
  });

  app.post('/api/projects/:projectId/ai-baselines', requireAuth, requireManagerOrAdmin, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) return void res.status(400).json({ error: 'Invalid project ID' });
    try {
      if (!(await requireProjectAccess(req, projectId))) return void res.status(403).json({ error: 'Forbidden' });
      const body = req.body ?? {};
      const goal = typeof body.goal === 'string' ? body.goal : null;
      const planJson =
        body.planJson && typeof body.planJson === 'object' && !Array.isArray(body.planJson)
          ? (body.planJson as Record<string, unknown>)
          : {};
      const accepted = Boolean(body.accepted);
      await saveAiPlanBaseline(projectId, req.profile!.id, goal, planJson, accepted);
      res.status(201).json({ ok: true });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save baseline' });
    }
  });
}
