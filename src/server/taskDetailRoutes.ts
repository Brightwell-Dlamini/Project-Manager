/**
 * Task detail API routes for SM3 Flow.
 * Subtasks, comments, attachments, AI task breakdown.
 */
import type { Express, RequestHandler } from 'express';
import {
  canUserAccessProject,
  createAttachmentRecord,
  createCommentRecord,
  createSubtaskRecord,
  deleteAttachmentRecord,
  deleteCommentRecord,
  deleteSubtaskRecord,
  getAttachmentById,
  getSubtaskTaskProject,
  getTaskById,
  listActivityLogsForTask,
  listAttachmentsForTask,
  listCommentsForTask,
  listSubtasksForTask,
  updateSubtaskRecord,
} from '../db/repository.ts';
import {
  createCommentSchema,
  createSubtaskSchema,
  updateSubtaskSchema,
} from '../lib/validations.ts';
import { type AuthRequest, requireAuth, isClient, rejectClientWrites } from '../middleware/auth.ts';
import { generateTaskBreakdown } from '../lib/ai.ts';
import {
  deleteAttachmentObject,
  readAttachmentBuffer,
  saveAttachmentBuffer,
} from '../lib/storage.ts';
import type { RealtimeEvent } from '../types/domain.ts';
import { createNotification } from '../db/notifications.ts';
import crypto from 'node:crypto';
import path from 'node:path';

export type RouteDeps = {
  broadcast: (event: RealtimeEvent) => void;
  upload: RequestHandler;
  parseId: (raw: string | undefined) => number | null;
};

export function registerTaskDetailRoutes(app: Express, deps: RouteDeps): void {
  const { broadcast, upload, parseId } = deps;

  app.post('/api/tasks/:taskId/subtasks', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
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
      const subtask = await createSubtaskRecord(taskId, parsed.data);
      const subtasks = await listSubtasksForTask(taskId);
      broadcast({ type: 'subtask:changed', projectId: task.projectId, taskId, subtasks });
      res.status(201).json({ subtask, subtasks });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to create subtask';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/subtasks/:subtaskId', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const subtaskId = parseId(req.params.subtaskId);
    if (!subtaskId) {
      res.status(400).json({ error: 'Invalid subtask ID' });
      return;
    }
    const parsed = updateSubtaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid subtask' });
      return;
    }
    try {
      const meta = await getSubtaskTaskProject(subtaskId);
      if (!meta) {
        res.status(404).json({ error: 'Subtask not found' });
        return;
      }
      const allowed = await canUserAccessProject(req.profile!, meta.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const subtask = await updateSubtaskRecord(subtaskId, parsed.data);
      const subtasks = await listSubtasksForTask(meta.taskId);
      broadcast({ type: 'subtask:changed', projectId: meta.projectId, taskId: meta.taskId, subtasks });
      res.json({ subtask, subtasks });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update subtask';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/subtasks/:subtaskId', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const subtaskId = parseId(req.params.subtaskId);
    if (!subtaskId) {
      res.status(400).json({ error: 'Invalid subtask ID' });
      return;
    }
    try {
      const meta = await getSubtaskTaskProject(subtaskId);
      if (!meta) {
        res.status(404).json({ error: 'Subtask not found' });
        return;
      }
      const allowed = await canUserAccessProject(req.profile!, meta.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      await deleteSubtaskRecord(subtaskId);
      const subtasks = await listSubtasksForTask(meta.taskId);
      broadcast({ type: 'subtask:changed', projectId: meta.projectId, taskId: meta.taskId, subtasks });
      res.json({ ok: true, subtasks });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete subtask';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/tasks/:taskId/comments', requireAuth, async (req: AuthRequest, res) => {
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
      if (isClient(req.profile) && task.clientVisible === false) {
        res.status(404).json({ error: 'Task not found' });
        return;
      }
      const comments = await listCommentsForTask(taskId);
      res.json({ comments });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load comments';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/tasks/:taskId/comments', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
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
      const comment = await createCommentRecord(taskId, req.profile!.id, parsed.data);
      const comments = await listCommentsForTask(taskId);
      broadcast({ type: 'comment:changed', projectId: task.projectId, taskId, comments });
      res.status(201).json({ comment, comments });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to create comment';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/comments/:commentId', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
    const commentId = parseId(req.params.commentId);
    if (!commentId) {
      res.status(400).json({ error: 'Invalid comment ID' });
      return;
    }
    try {
      const result = await deleteCommentRecord(commentId, req.profile!.id, req.profile!.role === 'admin');
      if (!result) {
        res.status(404).json({ error: 'Comment not found' });
        return;
      }
      const comments = await listCommentsForTask(result.taskId);
      broadcast({ type: 'comment:changed', projectId: result.projectId, taskId: result.taskId, comments });
      res.json({ ok: true, comments });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete comment';
      res.status(500).json({ error: message });
    }
  });

  const handleGetTaskDetail = async (req: AuthRequest, res: import('express').Response) => {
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
      if (isClient(req.profile) && task.clientVisible === false) {
        res.status(404).json({ error: 'Task not found' });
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
      const message = error instanceof Error ? error.message : 'Failed to load task detail';
      res.status(500).json({ error: message });
    }
  };

  app.get('/api/tasks/:taskId', requireAuth, handleGetTaskDetail);
  app.get('/api/tasks/:taskId/detail', requireAuth, handleGetTaskDetail);

  app.post('/api/tasks/:taskId/ai-breakdown', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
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
      const breakdown = await generateTaskBreakdown(task);
      res.json({ breakdown });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to generate breakdown';
      res.status(500).json({ error: message });
    }
  });

  app.post(
    '/api/tasks/:taskId/attachments',
    requireAuth,
    rejectClientWrites,
    upload,
    async (req: AuthRequest, res) => {
      const taskId = parseId(req.params.taskId);
      if (!taskId) {
        res.status(400).json({ error: 'Invalid task ID' });
        return;
      }
      const file = (req as AuthRequest & { file?: Express.Multer.File }).file;
      if (!file) {
        res.status(400).json({ error: 'No file uploaded' });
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
        const storageName = `${task.projectId}/${taskId}/${crypto.randomUUID()}${path.extname(file.originalname || '')}`;
        await saveAttachmentBuffer(storageName, file.buffer, file.mimetype);
        const attachment = await createAttachmentRecord({
          taskId,
          projectId: task.projectId,
          uploadedById: req.profile!.id,
          fileName: file.originalname || 'file',
          storageName,
          fileSize: file.size,
          mimeType: file.mimetype || 'application/octet-stream',
        });
        const attachments = await listAttachmentsForTask(taskId);
        broadcast({ type: 'attachment:changed', projectId: task.projectId, taskId, attachments });
        res.status(201).json({ attachment, attachments });
      } catch (error: unknown) {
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
      const buf = await readAttachmentBuffer(attachment.storageName);
      res.setHeader('Content-Type', attachment.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${attachment.fileName.replace(/"/g, '')}"`);
      res.send(buf);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to download attachment';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/attachments/:attachmentId', requireAuth, rejectClientWrites, async (req: AuthRequest, res) => {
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
      await deleteAttachmentObject(attachment.storageName);
      await deleteAttachmentRecord(attachmentId);
      const attachments = await listAttachmentsForTask(attachment.taskId);
      broadcast({
        type: 'attachment:changed',
        projectId: attachment.projectId,
        taskId: attachment.taskId,
        attachments,
      });
      res.json({ ok: true, attachments });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete attachment';
      res.status(500).json({ error: message });
    }
  });
}
