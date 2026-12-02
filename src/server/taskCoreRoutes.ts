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
} from '../middleware/auth.ts';
import { generateProjectTaskPlan } from '../lib/ai.ts';
import type { RealtimeEvent } from '../types/domain.ts';

export type RouteDeps = {
  broadcast: (event: RealtimeEvent) => void;
  upload: RequestHandler;
  parseId: (raw: string | undefined) => number | null;
};

export function registerTaskCoreRoutes(app: Express, deps: RouteDeps): void {
  const { broadcast, parseId } = deps;

  app.get('/api/my-tasks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const tasks = await listTasksForUser(req.profile!);
      res.json({ tasks });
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
      const tasks = await listTasksForProject(projectId);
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
          const { task } = await createTaskRecord(req.profile!.id, {
            projectId,
            title: item.title,
            description: item.description ?? null,
            status: item.status,
            priority: item.priority,
            assigneeId: null,
            dueDate: item.dueDate || null,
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

  app.post('/api/tasks', requireAuth, async (req: AuthRequest, res) => {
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
      const { task } = await createTaskRecord(req.profile!.id, parsed.data);
      const hydrated = (await getTaskById(task.id)) ?? task;
      broadcast({ type: 'task:created', projectId: parsed.data.projectId, task: hydrated });
      res.status(201).json({ task: hydrated });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to create task';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/projects/:projectId/tasks', requireAuth, async (req: AuthRequest, res) => {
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
      const { task } = await createTaskRecord(req.profile!.id, parsed.data);
      const hydrated = (await getTaskById(task.id)) ?? task;
      broadcast({ type: 'task:created', projectId, task: hydrated });
      res.status(201).json({ task: hydrated });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to create task';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/tasks/:taskId', requireAuth, async (req: AuthRequest, res) => {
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
      broadcast({ type: 'task:updated', projectId: existing.projectId, task: hydrated });
      res.json({ task: hydrated });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update task';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/tasks/:taskId', requireAuth, async (req: AuthRequest, res) => {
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
