/**
 * Task core API routes for SM3 Flow.
 * My-tasks, project task lists, AI project plan, task CRUD.
 */
import type { Express, RequestHandler } from 'express';
import {
  canUserAccessProject,
  createSubtaskRecord,
  createTaskRecord,
  deleteTaskRecord,
  getProjectById,
  getTaskById,
  listProjectsForUser,
  listTasksForProject,
  listTasksForUser,
  updateTaskRecord,
} from '../db/repository.ts';
import {
  aiCommitPlanSchema,
  aiProjectPlanRequestSchema,
  createTaskSchema,
  updateTaskSchema,
} from '../lib/validations.ts';
import {
  type AuthRequest,
  requireAuth,
  requireManagerOrAdmin,
  isClient,
  rejectClientWrites,
} from '../middleware/auth.ts';
import { generateProjectTaskPlan } from '../lib/ai.ts';
import type { RealtimeEvent } from '../types/domain.ts';
import { createNotification, notifyClientOrgContacts, notifyTaskAudience } from '../db/notifications.ts';

export type RouteDeps = {
  broadcast: (event: RealtimeEvent) => void;
  upload: RequestHandler;
  parseId: (raw: string | undefined) => number | null;
};

export function registerTaskCoreRoutes(app: Express, deps: RouteDeps): void {
  const { broadcast, parseId } = deps;

  app.get('/api/my-tasks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      if (profile.role === 'admin' || profile.role === 'manager') {
        const projects = await listProjectsForUser(profile);
        const activeIds = projects.filter((p) => !p.isArchived).map((p) => p.id);
        const batches = await Promise.all(activeIds.map((id) => listTasksForProject(id)));
        const tasks = batches.flat().sort((a, b) => {
          const da = a.dueDate ?? '9999-99-99';
          const db = b.dueDate ?? '9999-99-99';
          return da.localeCompare(db);
        });
        res.json({ tasks, scope: 'workspace' });
        return;
      }
      if (isClient(profile)) {
        const projects = await listProjectsForUser(profile);
        const batches = await Promise.all(projects.map((p) => listTasksForProject(p.id)));
        const tasks = batches
          .flat()
          .filter((t) => t.clientVisible !== false)
          .sort((a, b) => {
            const da = a.dueDate ?? '9999-99-99';
            const db = b.dueDate ?? '9999-99-99';
            return da.localeCompare(db);
          });
        res.json({ tasks, scope: 'client' });
        return;
      }
      const tasks = await listTasksForUser(profile);
      res.json({ tasks, scope: 'assigned' });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load your tasks';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/projects/:projectId/tasks', requireAuth, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project ID' });
      return;
    }
    try {
      const allowed = await canUserAccessProject(req.profile!, projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const tasksRaw = await listTasksForProject(projectId);
      const tasks = isClient(req.profile)
        ? tasksRaw.filter((t) => t.clientVisible !== false)
        : tasksRaw;
      res.json({ tasks });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load tasks';
      res.status(500).json({ error: message });
    }
  });

  app.post(
    '/api/projects/:projectId/ai-plan',
    requireAuth,
    requireManagerOrAdmin,
    async (req: AuthRequest, res) => {
      const projectId = parseId(req.params.projectId);
      if (!projectId) {
        res.status(400).json({ error: 'Invalid project ID' });
        return;
      }
      const parsed = aiProjectPlanRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid plan request' });
        return;
      }
      try {
        const allowed = await canUserAccessProject(req.profile!, projectId);
        if (!allowed) {
          res.status(403).json({ error: 'Forbidden' });
          return;
        }
        const [project, existingTasks] = await Promise.all([
          getProjectById(projectId),
          listTasksForProject(projectId),
        ]);
        if (!project) {
          res.status(404).json({ error: 'Project not found' });
          return;
        }
        const plan = await generateProjectTaskPlan(project, existingTasks, parsed.data.goal);
        res.json({ plan });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to generate project plan';
        res.status(500).json({ error: message });
      }
    },
  );

  app.post(
    '/api/projects/:projectId/ai-plan/commit',
    requireAuth,
    requireManagerOrAdmin,
    async (req: AuthRequest, res) => {
      const projectId = parseId(req.params.projectId);
      if (!projectId) {
        res.status(400).json({ error: 'Invalid project ID' });
        return;
      }
      const parsed = aiCommitPlanSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid tasks payload' });
        return;
      }
      try {
        const allowed = await canUserAccessProject(req.profile!, projectId);
        if (!allowed) {
          res.status(403).json({ error: 'Forbidden' });
          return;
        }
        const createdTasks = [];
        for (const item of parsed.data.tasks) {
          const task = await createTaskRecord(req.profile!.id, {
            projectId,
            title: item.title,
            description: item.description ?? null,
            status: item.status,
            priority: item.priority,
            assigneeId: null,
            dueDate: null,
            tags: item.tags,
            isMilestone: item.isMilestone,
          });
          for (const subTitle of item.subtasks ?? []) {
            await createSubtaskRecord(task.id, { title: subTitle, assigneeId: null });
          }
          const hydrated = (await getTaskById(task.id)) ?? task;
          createdTasks.push(hydrated);
          broadcast({ type: 'task:created', projectId, task: hydrated });
        }
        res.status(201).json({ tasks: createdTasks });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to commit plan';
        res.status(500).json({ error: message });
      }
    },
  );

  app.post('/api/tasks', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const parsed = createTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid task payload' });
      return;
    }
    try {
      const allowed = await canUserAccessProject(req.profile!, parsed.data.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const task = await createTaskRecord(req.profile!.id, {
        ...parsed.data,
        projectId: parsed.data.projectId!,
      });
      const hydrated = (await getTaskById(task.id)) ?? task;
      if (hydrated.assigneeId && hydrated.assigneeId !== req.profile!.id) {
        await createNotification({
          userId: hydrated.assigneeId,
          type: 'task_assigned',
          title: 'New task assigned to you',
          body: hydrated.title,
          taskId: hydrated.id,
          projectId: hydrated.projectId,
        });
      }
      broadcast({ type: 'task:created', projectId: parsed.data.projectId!, task: hydrated });
      res.status(201).json({ task: hydrated });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to create task';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/projects/:projectId/tasks', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const projectId = parseId(req.params.projectId);
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project ID' });
      return;
    }
    const parsed = createTaskSchema.safeParse({ ...req.body, projectId });
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid task payload' });
      return;
    }
    try {
      const allowed = await canUserAccessProject(req.profile!, projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const task = await createTaskRecord(req.profile!.id, { ...parsed.data, projectId });
      const hydrated = (await getTaskById(task.id)) ?? task;
      if (hydrated.assigneeId && hydrated.assigneeId !== req.profile!.id) {
        await createNotification({
          userId: hydrated.assigneeId,
          type: 'task_assigned',
          title: 'New task assigned to you',
          body: hydrated.title,
          taskId: hydrated.id,
          projectId: hydrated.projectId,
        });
      }
      broadcast({ type: 'task:created', projectId, task: hydrated });
      res.status(201).json({ task: hydrated });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to create task';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/tasks/:taskId', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const taskId = parseId(req.params.taskId);
    if (!taskId) {
      res.status(400).json({ error: 'Invalid task ID' });
      return;
    }
    const parsed = updateTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid task payload' });
      return;
    }
    try {
      const existing = await getTaskById(taskId);
      if (!existing) {
        res.status(404).json({ error: 'Task not found' });
        return;
      }
      const allowed = await canUserAccessProject(req.profile!, existing.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const updated = await updateTaskRecord(taskId, req.profile!.id, parsed.data);
      if (!updated) {
        res.status(404).json({ error: 'Task not found' });
        return;
      }
      const hydrated = (await getTaskById(taskId)) ?? updated.task;
      if (
        parsed.data.assigneeId &&
        parsed.data.assigneeId !== existing.assigneeId &&
        parsed.data.assigneeId !== req.profile!.id
      ) {
        await createNotification({
          userId: parsed.data.assigneeId,
          type: 'task_assigned',
          title: 'Task assigned to you',
          body: hydrated.title,
          taskId: hydrated.id,
          projectId: hydrated.projectId,
        });
      }
      if (parsed.data.status && parsed.data.status !== existing.status) {
        await notifyTaskAudience({
          taskId: hydrated.id,
          projectId: hydrated.projectId,
          actorUserId: req.profile!.id,
          type: 'task_status',
          title: `Status → ${String(parsed.data.status).replace(/_/g, ' ')}`,
          body: hydrated.title,
          extraUserIds: hydrated.assigneeId ? [hydrated.assigneeId] : [],
        });
        if (parsed.data.status === 'done' && (hydrated.isMilestone || existing.isMilestone)) {
          void notifyClientOrgContacts({
            projectId: hydrated.projectId,
            type: 'milestone',
            title: 'Milestone completed',
            body: hydrated.title,
            actorUserId: req.profile!.id,
          });
        }
      }
      broadcast({ type: 'task:updated', projectId: hydrated.projectId, task: hydrated });
      res.json({ task: hydrated });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update task';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/tasks/:taskId', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const taskId = parseId(req.params.taskId);
    if (!taskId) {
      res.status(400).json({ error: 'Invalid task ID' });
      return;
    }
    try {
      const existing = await getTaskById(taskId);
      if (!existing) {
        res.status(404).json({ error: 'Task not found' });
        return;
      }
      const allowed = await canUserAccessProject(req.profile!, existing.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      await deleteTaskRecord(taskId);
      broadcast({ type: 'task:deleted', projectId: existing.projectId, taskId });
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete task';
      res.status(500).json({ error: message });
    }
  });
}
