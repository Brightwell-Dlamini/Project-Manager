import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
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
} from './src/db/repository.ts';
import {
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
  aiProjectPlanRequestSchema,
  aiCommitPlanSchema,
} from './src/lib/validations.ts';
import {
  type AuthRequest,
  requireAdmin,
  requireAuth,
  requireManagerOrAdmin,
} from './src/middleware/auth.ts';
import { broadcastProjectEvent, setupRealtimeWebSocket } from './src/lib/realtime.ts';
import {
  generateExecutiveBrief,
  generateMyFocusPlan,
  generateProjectTaskPlan,
  generateTaskBreakdown,
} from './src/lib/ai.ts';

const PORT = Number(process.env.PORT) || 3000;
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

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

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeId = crypto.randomUUID();
      cb(null, `${safeId}${ext}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (BLOCKED_EXTENSIONS.has(ext)) {
      cb(new Error('This file type is blocked for security reasons.'));
      return;
    }
    cb(null, true);
  },
});

function parseId(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Current user & workspace bootstrap
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const settings = await getOrInitWorkspaceSettings();
      res.json({
        profile: req.profile,
        workspace: settings,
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
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile payload' });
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
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid project payload' });
        return;
      }
      try {
        const updated = await updateProjectRecord(projectId, req.profile!.id, parsed.data);
        if (!updated) {
          res.status(404).json({ error: 'Project not found' });
          return;
        }
        void broadcastProjectEvent({ type: 'project:updated', projectId });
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
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid member payload' });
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
        void broadcastProjectEvent({ type: 'project:updated', projectId });
        res.json({ project: updated });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to update project members';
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

  // Tasks endpoints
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

  // SM3 Intelligence: Smart Project Plan Preview & Commit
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
          const { task, activity } = await createTaskRecord(req.profile!.id, {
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
          for (const subTitle of item.subtasks) {
            await createSubtaskRecord(task.id, { title: subTitle, assigneeId: null });
          }
          const hydrated = (await getTaskById(task.id)) ?? task;
          createdTasks.push(hydrated);
          void broadcastProjectEvent({
            type: 'task:created',
            projectId,
            task: hydrated,
          });
          void broadcastProjectEvent({
            type: 'activity:created',
            projectId,
            activity,
          });
        }
        res.status(201).json({ tasks: createdTasks });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to create planned tasks';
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
        res.status(403).json({ error: 'Forbidden: You cannot create tasks in this project' });
        return;
      }
      const { task, activity } = await createTaskRecord(req.profile!.id, parsed.data);
      void broadcastProjectEvent({
        type: 'task:created',
        projectId: task.projectId,
        task,
      });
      void broadcastProjectEvent({
        type: 'activity:created',
        projectId: task.projectId,
        activity,
      });
      res.status(201).json({ task });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to create task';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/tasks/:taskId', requireAuth, async (req: AuthRequest, res) => {
    const taskId = parseId(req.params.taskId);
    if (!taskId) {
      res.status(400).json({ error: 'Invalid task ID' });
      return;
    }
    try {
      const task = await getTaskById(taskId);
      if (!task) {
        res.status(404).json({ error: 'Task not found' });
        return;
      }
      const allowed = await canUserAccessProject(req.profile!, task.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const [subtasks, comments, attachments, activity] = await Promise.all([
        listSubtasksForTask(taskId),
        listCommentsForTask(taskId),
        listAttachmentsForTask(taskId),
        listActivityLogsForTask(taskId),
      ]);
      res.json({ task, subtasks, comments, attachments, activity });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load task details';
      res.status(500).json({ error: message });
    }
  });

  // SM3 Intelligence: Task Acceptance Criteria & Subtask Breakdown
  app.post('/api/tasks/:taskId/ai-breakdown', requireAuth, async (req: AuthRequest, res) => {
    const taskId = parseId(req.params.taskId);
    if (!taskId) {
      res.status(400).json({ error: 'Invalid task ID' });
      return;
    }
    try {
      const task = await getTaskById(taskId);
      if (!task) {
        res.status(404).json({ error: 'Task not found' });
        return;
      }
      const allowed = await canUserAccessProject(req.profile!, task.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const existingSubtasks = await listSubtasksForTask(taskId);
      const breakdown = await generateTaskBreakdown(task, existingSubtasks);
      res.json({ breakdown });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to break down task';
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
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid task update' });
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

      const result = await updateTaskRecord(taskId, req.profile!.id, parsed.data);
      if (!result) {
        res.status(404).json({ error: 'Task not found' });
        return;
      }

      void broadcastProjectEvent({
        type: 'task:updated',
        projectId: result.task.projectId,
        task: result.task,
      });
      if (result.activity) {
        void broadcastProjectEvent({
          type: 'activity:created',
          projectId: result.task.projectId,
          activity: result.activity,
        });
      }

      res.json({ task: result.task });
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
      if (
        req.profile!.role !== 'admin' &&
        req.profile!.role !== 'manager' &&
        existing.reporterId !== req.profile!.id
      ) {
        res.status(403).json({ error: 'Only managers, admins, or the task reporter can delete tasks' });
        return;
      }
      await deleteTaskRecord(taskId);
      void broadcastProjectEvent({
        type: 'task:deleted',
        projectId: existing.projectId,
        taskId,
      });
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete task';
      res.status(500).json({ error: message });
    }
  });

  // Subtasks
  app.post('/api/tasks/:taskId/subtasks', requireAuth, async (req: AuthRequest, res) => {
    const taskId = parseId(req.params.taskId);
    if (!taskId) {
      res.status(400).json({ error: 'Invalid task ID' });
      return;
    }
    const parsed = createSubtaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid subtask' });
      return;
    }
    try {
      const task = await getTaskById(taskId);
      if (!task) {
        res.status(404).json({ error: 'Task not found' });
        return;
      }
      const allowed = await canUserAccessProject(req.profile!, task.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const subtasks = await createSubtaskRecord(taskId, parsed.data);
      const refreshedTask = await getTaskById(taskId);
      if (refreshedTask) {
        void broadcastProjectEvent({
          type: 'task:updated',
          projectId: task.projectId,
          task: refreshedTask,
        });
      }
      void broadcastProjectEvent({
        type: 'subtask:changed',
        projectId: task.projectId,
        taskId,
        subtasks,
      });
      res.status(201).json({ subtasks });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to create subtask';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/subtasks/:subtaskId', requireAuth, async (req: AuthRequest, res) => {
    const subtaskId = parseId(req.params.subtaskId);
    if (!subtaskId) {
      res.status(400).json({ error: 'Invalid subtask ID' });
      return;
    }
    const parsed = updateSubtaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid subtask update' });
      return;
    }
    try {
      const updated = await updateSubtaskRecord(subtaskId, parsed.data);
      if (!updated) {
        res.status(404).json({ error: 'Subtask not found' });
        return;
      }
      const task = await getTaskById(updated.taskId);
      if (task) {
        const allowed = await canUserAccessProject(req.profile!, task.projectId);
        if (!allowed) {
          res.status(403).json({ error: 'Forbidden' });
          return;
        }
        void broadcastProjectEvent({
          type: 'task:updated',
          projectId: task.projectId,
          task,
        });
        void broadcastProjectEvent({
          type: 'subtask:changed',
          projectId: task.projectId,
          taskId: task.id,
          subtasks: updated.subtasks,
        });
      }
      res.json({ subtasks: updated.subtasks });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update subtask';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/subtasks/:subtaskId', requireAuth, async (req: AuthRequest, res) => {
    const subtaskId = parseId(req.params.subtaskId);
    if (!subtaskId) {
      res.status(400).json({ error: 'Invalid subtask ID' });
      return;
    }
    try {
      const result = await deleteSubtaskRecord(subtaskId);
      if (!result) {
        res.status(404).json({ error: 'Subtask not found' });
        return;
      }
      const task = await getTaskById(result.taskId);
      if (task) {
        void broadcastProjectEvent({
          type: 'task:updated',
          projectId: task.projectId,
          task,
        });
        void broadcastProjectEvent({
          type: 'subtask:changed',
          projectId: task.projectId,
          taskId: task.id,
          subtasks: result.subtasks,
        });
      }
      res.json({ subtasks: result.subtasks });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete subtask';
      res.status(500).json({ error: message });
    }
  });

  // Comments
  app.post('/api/tasks/:taskId/comments', requireAuth, async (req: AuthRequest, res) => {
    const taskId = parseId(req.params.taskId);
    if (!taskId) {
      res.status(400).json({ error: 'Invalid task ID' });
      return;
    }
    const parsed = createCommentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid comment' });
      return;
    }
    try {
      const task = await getTaskById(taskId);
      if (!task) {
        res.status(404).json({ error: 'Task not found' });
        return;
      }
      const allowed = await canUserAccessProject(req.profile!, task.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const { comment, activity } = await createCommentRecord(
        taskId,
        task.projectId,
        req.profile!.id,
        parsed.data,
      );
      const refreshedTask = await getTaskById(taskId);
      if (refreshedTask) {
        void broadcastProjectEvent({
          type: 'task:updated',
          projectId: task.projectId,
          task: refreshedTask,
        });
      }
      void broadcastProjectEvent({
        type: 'comment:created',
        projectId: task.projectId,
        taskId,
        comment,
      });
      void broadcastProjectEvent({
        type: 'activity:created',
        projectId: task.projectId,
        activity,
      });
      res.status(201).json({ comment });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to post comment';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/comments/:commentId', requireAuth, async (req: AuthRequest, res) => {
    const commentId = parseId(req.params.commentId);
    if (!commentId) {
      res.status(400).json({ error: 'Invalid comment ID' });
      return;
    }
    try {
      const resDel = await deleteCommentRecord(commentId, req.profile!);
      if (!resDel.found) {
        res.status(404).json({ error: 'Comment not found' });
        return;
      }
      if (resDel.forbidden) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const task = await getTaskById(resDel.taskId);
      if (task) {
        void broadcastProjectEvent({
          type: 'comment:deleted',
          projectId: task.projectId,
          taskId: task.id,
          commentId,
        });
      }
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete comment';
      res.status(500).json({ error: message });
    }
  });

  // File Attachments (upload, download, delete)
  app.post(
    '/api/tasks/:taskId/attachments',
    requireAuth,
    upload.single('file'),
    async (req: AuthRequest, res) => {
      const taskId = parseId(req.params.taskId);
      if (!taskId) {
        if (req.file) fs.unlink(req.file.path, () => {});
        res.status(400).json({ error: 'Invalid task ID' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No file uploaded' });
        return;
      }
      try {
        const task = await getTaskById(taskId);
        if (!task) {
          fs.unlink(req.file.path, () => {});
          res.status(404).json({ error: 'Task not found' });
          return;
        }
        const allowed = await canUserAccessProject(req.profile!, task.projectId);
        if (!allowed) {
          fs.unlink(req.file.path, () => {});
          res.status(403).json({ error: 'Forbidden' });
          return;
        }

        const cleanName = path.basename(req.file.originalname).replace(/[^\w.\- ()]/g, '_');
        const attachment = await createAttachmentRecord({
          taskId,
          projectId: task.projectId,
          uploadedById: req.profile!.id,
          fileName: cleanName || 'attachment',
          storageName: req.file.filename,
          fileSize: req.file.size,
          mimeType: req.file.mimetype || 'application/octet-stream',
        });

        const refreshedTask = await getTaskById(taskId);
        if (refreshedTask) {
          void broadcastProjectEvent({
            type: 'task:updated',
            projectId: task.projectId,
            task: refreshedTask,
          });
        }
        void broadcastProjectEvent({
          type: 'attachment:changed',
          projectId: task.projectId,
          taskId,
        });
        res.status(201).json({ attachment });
      } catch (error: unknown) {
        if (req.file) fs.unlink(req.file.path, () => {});
        const message = error instanceof Error ? error.message : 'Failed to upload attachment';
        res.status(500).json({ error: message });
      }
    },
  );

  app.get('/api/attachments/:attachmentId/download', requireAuth, async (req: AuthRequest, res) => {
    const attachmentId = parseId(req.params.attachmentId);
    if (!attachmentId) {
      res.status(400).json({ error: 'Invalid attachment ID' });
      return;
    }
    try {
      const attachment = await getAttachmentById(attachmentId);
      if (!attachment) {
        res.status(404).json({ error: 'Attachment not found' });
        return;
      }
      const allowed = await canUserAccessProject(req.profile!, attachment.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const resolvedPath = path.resolve(UPLOAD_DIR, attachment.storageName);
      if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid file path' });
        return;
      }
      if (!fs.existsSync(resolvedPath)) {
        res.status(404).json({ error: 'File no longer exists on server' });
        return;
      }

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.download(resolvedPath, attachment.fileName);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to download attachment';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/attachments/:attachmentId', requireAuth, async (req: AuthRequest, res) => {
    const attachmentId = parseId(req.params.attachmentId);
    if (!attachmentId) {
      res.status(400).json({ error: 'Invalid attachment ID' });
      return;
    }
    try {
      const result = await deleteAttachmentRecord(attachmentId, req.profile!);
      if (!result.found) {
        res.status(404).json({ error: 'Attachment not found' });
        return;
      }
      if (result.forbidden) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const resolvedPath = path.resolve(UPLOAD_DIR, result.attachment.storageName);
      if (resolvedPath.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolvedPath)) {
        fs.unlink(resolvedPath, () => {});
      }
      const refreshedTask = await getTaskById(result.attachment.taskId);
      if (refreshedTask) {
        void broadcastProjectEvent({
          type: 'task:updated',
          projectId: result.attachment.projectId,
          task: refreshedTask,
        });
      }
      void broadcastProjectEvent({
        type: 'attachment:changed',
        projectId: result.attachment.projectId,
        taskId: result.attachment.taskId,
      });
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete attachment';
      res.status(500).json({ error: message });
    }
  });

  // Multer error handler
  app.use(
    (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (err instanceof multer.MulterError) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (err instanceof Error && err.message.includes('file type is blocked')) {
        res.status(400).json({ error: err.message });
        return;
      }
      next(err);
    },
  );

  const server = http.createServer(app);
  setupRealtimeWebSocket(server);

  // Vite dev middleware or production static serving
  if (process.env.NODE_ENV !== 'production') {
    const disableHmr = process.env.DISABLE_HMR === 'true';

    if (disableHmr) {
      // Vite 8 injects /@vite/client into index.html and still attempts a WebSocket
      // connection to port 24678 unless /@vite/client is shimmed when HMR is disabled.
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server },
        ws: disableHmr ? false : { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SM3 Flow server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
