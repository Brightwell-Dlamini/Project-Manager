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
import { type AuthRequest, requireAuth } from '../middleware/auth.ts';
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
      const subtask = await createSubtaskRecord(taskId, parsed.data);
      const subtasks = await listSubtasksForTask(taskId);
      broadcast({ type: 'subtask:changed', projectId: task.projectId, taskId, subtasks });
      res.status(201).json({ subtask, subtasks });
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
      const result = await updateSubtaskRecord(subtaskId, parsed.data);
      if (!result) {
        res.status(404).json({ error: 'Subtask not found' });
        return;
      }
      const subtask = result.subtasks.find((s) => s.id === subtaskId) ?? null;
      broadcast({
        type: 'subtask:changed',
        projectId: meta.projectId,
        taskId: result.taskId,
        subtasks: result.subtasks,
      });
      res.json({ subtask, subtasks: result.subtasks });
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
      const result = await deleteSubtaskRecord(subtaskId);
      if (!result) {
        res.status(404).json({ error: 'Subtask not found' });
        return;
      }
      broadcast({
        type: 'subtask:changed',
        projectId: meta.projectId,
        taskId: result.taskId,
        subtasks: result.subtasks,
      });
      res.json({ ok: true, subtasks: result.subtasks });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete subtask';
      res.status(500).json({ error: message });
    }
  });

  // Comments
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
      const comments = await listCommentsForTask(taskId);
      res.json({ comments });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load comments';
      res.status(500).json({ error: message });
    }
  });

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
      const { comment } = await createCommentRecord(taskId, task.projectId, req.profile!.id, parsed.data);

      // Notify mentioned users (skip self)
      const mentioned = Array.isArray(parsed.data.mentionedUserIds)
        ? parsed.data.mentionedUserIds
        : Array.isArray(comment.mentionedUserIds)
          ? comment.mentionedUserIds
          : [];
      const uniqueMentions = Array.from(new Set(mentioned.filter((id) => id && id !== req.profile!.id)));
      const authorName = req.profile!.fullName || req.profile!.email;
      const snippet =
        (parsed.data.body || comment.body || '').trim().slice(0, 120) +
        ((parsed.data.body || comment.body || '').length > 120 ? '…' : '');

      await Promise.all(
        uniqueMentions.map((userId) =>
          createNotification({
            userId,
            type: 'mention',
            title: `${authorName} mentioned you`,
            body: snippet || task.title,
            taskId: task.id,
            projectId: task.projectId,
          }),
        ),
      );

      broadcast({
        type: 'comment:created',
        projectId: task.projectId,
        taskId,
        comment,
      });
      res.status(201).json({ comment });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to create comment';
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
      const result = await deleteCommentRecord(commentId, req.profile!);
      if (!result.found) {
        res.status(404).json({ error: 'Comment not found' });
        return;
      }
      if (result.forbidden) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      broadcast({
        type: 'comment:deleted',
        projectId: result.projectId,
        taskId: result.taskId,
        commentId,
      });
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete comment';
      res.status(500).json({ error: message });
    }
  });

  // Task detail bundle (subtasks, comments, attachments, activity)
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

  // AI task breakdown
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
      const message = error instanceof Error ? error.message : 'Failed to generate breakdown';
      res.status(500).json({ error: message });
    }
  });

  // Attachments
  app.post(
    '/api/tasks/:taskId/attachments',
    requireAuth,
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
        const ext = path.extname(file.originalname).toLowerCase() || '';
        const storageName = `${crypto.randomUUID()}${ext}`;
        await saveAttachmentBuffer({
          storageName,
          buffer: file.buffer,
          mimeType: file.mimetype || 'application/octet-stream',
        });
        const attachment = await createAttachmentRecord({
          taskId,
          projectId: task.projectId,
          uploadedById: req.profile!.id,
          fileName: file.originalname,
          storageName,
          fileSize: file.size,
          mimeType: file.mimetype || 'application/octet-stream',
        });
        broadcast({ type: 'attachment:changed', projectId: task.projectId, taskId });
        res.status(201).json({ attachment });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to upload attachment';
        const status = message.includes('require SUPABASE_URL') ? 503 : 500;
        res.status(status).json({ error: message });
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
      const fileBuffer = await readAttachmentBuffer(attachment.storageName);
      if (!fileBuffer) {
        res.status(404).json({ error: 'File no longer exists in storage' });
        return;
      }
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', attachment.mimeType || 'application/octet-stream');
      res.attachment(attachment.fileName);
      res.send(fileBuffer);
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
      await deleteAttachmentObject(result.attachment.storageName);
      broadcast({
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
}
