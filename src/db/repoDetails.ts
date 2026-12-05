import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  activityLogs,
  profiles,
  subtasks,
  taskAttachments,
  taskComments,
  tasks,
} from './schema.ts';
import type { Profile, TaskAttachment, TaskComment } from '../types/domain.ts';
import { dbError, toIso, serializeProfile } from './helpers.ts';

export async function listSubtasksForTask(taskId: number) {
  try {
    const rows = await db
      .select()
      .from(subtasks)
      .where(eq(subtasks.taskId, taskId))
      .orderBy(asc(subtasks.position), asc(subtasks.id));

    return rows.map((s) => ({
      id: s.id,
      taskId: s.taskId,
      title: s.title,
      isCompleted: s.isCompleted,
      position: s.position,
      assigneeId: s.assigneeId,
      createdAt: toIso(s.createdAt) ?? new Date().toISOString(),
      updatedAt: toIso(s.updatedAt) ?? new Date().toISOString(),
    }));
  } catch (error) {
    throw dbError('Failed to fetch subtasks', error);
  }
}

export async function createSubtaskRecord(
  taskId: number,
  input: { title: string; assigneeId?: number | null },
) {
  try {
    const maxPos = await db
      .select({ maxPos: sql<number>`coalesce(max(${subtasks.position}), -1)` })
      .from(subtasks)
      .where(eq(subtasks.taskId, taskId));
    const position = (maxPos[0]?.maxPos ?? -1) + 1;

    const inserted = await db
      .insert(subtasks)
      .values({
        taskId,
        title: input.title,
        assigneeId: input.assigneeId ?? null,
        position,
      })
      .returning();

    const s = inserted[0];
    return {
      id: s.id,
      taskId: s.taskId,
      title: s.title,
      isCompleted: s.isCompleted,
      position: s.position,
      assigneeId: s.assigneeId,
      createdAt: toIso(s.createdAt) ?? new Date().toISOString(),
      updatedAt: toIso(s.updatedAt) ?? new Date().toISOString(),
    };
  } catch (error) {
    throw dbError('Failed to create subtask', error);
  }
}

export async function getSubtaskTaskProject(subtaskId: number) {
  try {
    const rows = await db
      .select({
        subtaskId: subtasks.id,
        taskId: subtasks.taskId,
        projectId: tasks.projectId,
      })
      .from(subtasks)
      .innerJoin(tasks, eq(subtasks.taskId, tasks.id))
      .where(eq(subtasks.id, subtaskId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    throw dbError('Failed to resolve subtask project', error);
  }
}

export async function updateSubtaskRecord(
  subtaskId: number,
  input: { title?: string; isCompleted?: boolean; position?: number; assigneeId?: number | null },
) {
  try {
    const existing = await db.select().from(subtasks).where(eq(subtasks.id, subtaskId)).limit(1);
    if (existing.length === 0) return null;

    await db
      .update(subtasks)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.isCompleted !== undefined ? { isCompleted: input.isCompleted } : {}),
        ...(input.position !== undefined ? { position: input.position } : {}),
        ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
        updatedAt: new Date(),
      })
      .where(eq(subtasks.id, subtaskId));

    const taskId = existing[0].taskId;
    const list = await listSubtasksForTask(taskId);
    return { taskId, subtasks: list };
  } catch (error) {
    throw dbError('Failed to update subtask', error);
  }
}

export async function deleteSubtaskRecord(subtaskId: number) {
  try {
    const existing = await db.select().from(subtasks).where(eq(subtasks.id, subtaskId)).limit(1);
    if (existing.length === 0) return null;
    const taskId = existing[0].taskId;
    await db.delete(subtasks).where(eq(subtasks.id, subtaskId));
    const list = await listSubtasksForTask(taskId);
    return { taskId, subtasks: list };
  } catch (error) {
    throw dbError('Failed to delete subtask', error);
  }
}

export async function listCommentsForTask(taskId: number): Promise<TaskComment[]> {
  try {
    const rows = await db
      .select()
      .from(taskComments)
      .where(eq(taskComments.taskId, taskId))
      .orderBy(asc(taskComments.createdAt));
    const allProfiles = await db.select().from(profiles);
    const profileMap = new Map(allProfiles.map((p) => [p.id, serializeProfile(p)]));
    return rows.map((c) => ({
      id: c.id,
      taskId: c.taskId,
      authorId: c.authorId,
      body: c.body,
      mentionedUserIds: Array.isArray(c.mentionedUserIds) ? c.mentionedUserIds : [],
      createdAt: toIso(c.createdAt) ?? new Date().toISOString(),
      updatedAt: toIso(c.updatedAt) ?? new Date().toISOString(),
      author: profileMap.get(c.authorId),
    }));
  } catch (error) {
    throw dbError('Failed to list comments', error);
  }
}

export async function createCommentRecord(
  taskId: number,
  projectId: number,
  authorId: number,
  input: { body: string; mentionedUserIds?: number[] },
) {
  try {
    const inserted = await db
      .insert(taskComments)
      .values({
        taskId,
        authorId,
        body: input.body,
        mentionedUserIds: input.mentionedUserIds ?? [],
      })
      .returning();

    const c = inserted[0];
    await db.insert(activityLogs).values({
      projectId,
      taskId,
      actorId: authorId,
      action: 'comment.created',
      changes: { body: input.body.slice(0, 200) },
    });

    const authorRows = await db.select().from(profiles).where(eq(profiles.id, authorId)).limit(1);
    return {
      comment: {
        id: c.id,
        taskId: c.taskId,
        authorId: c.authorId,
        body: c.body,
        mentionedUserIds: Array.isArray(c.mentionedUserIds) ? c.mentionedUserIds : [],
        createdAt: toIso(c.createdAt) ?? new Date().toISOString(),
        updatedAt: toIso(c.updatedAt) ?? new Date().toISOString(),
        author: authorRows[0] ? serializeProfile(authorRows[0]) : undefined,
      } as TaskComment,
    };
  } catch (error) {
    throw dbError('Failed to create comment', error);
  }
}

export async function deleteCommentRecord(commentId: number, profile: Profile) {
  try {
    const rows = await db
      .select({
        id: taskComments.id,
        authorId: taskComments.authorId,
        taskId: taskComments.taskId,
        projectId: tasks.projectId,
      })
      .from(taskComments)
      .innerJoin(tasks, eq(taskComments.taskId, tasks.id))
      .where(eq(taskComments.id, commentId))
      .limit(1);

    if (rows.length === 0) return { found: false, forbidden: false, projectId: 0, taskId: 0 };
    const row = rows[0];
    const isAdmin = profile.role === 'admin' || profile.role === 'manager';
    if (row.authorId !== profile.id && !isAdmin) {
      return { found: true, forbidden: true, projectId: row.projectId, taskId: row.taskId };
    }
    await db.delete(taskComments).where(eq(taskComments.id, commentId));
    return { found: true, forbidden: false, projectId: row.projectId, taskId: row.taskId };
  } catch (error) {
    throw dbError('Failed to delete comment', error);
  }
}

export async function listAttachmentsForTask(taskId: number): Promise<TaskAttachment[]> {
  try {
    const rows = await db
      .select()
      .from(taskAttachments)
      .where(eq(taskAttachments.taskId, taskId))
      .orderBy(desc(taskAttachments.createdAt));
    const allProfiles = await db.select().from(profiles);
    const profileMap = new Map(allProfiles.map((p) => [p.id, serializeProfile(p)]));
    return rows.map((a) => ({
      id: a.id,
      taskId: a.taskId,
      projectId: a.projectId,
      uploadedById: a.uploadedById,
      fileName: a.fileName,
      storageName: a.storageName,
      fileSize: a.fileSize,
      mimeType: a.mimeType,
      createdAt: toIso(a.createdAt) ?? new Date().toISOString(),
      uploader: profileMap.get(a.uploadedById),
    }));
  } catch (error) {
    throw dbError('Failed to list attachments', error);
  }
}

export async function createAttachmentRecord(input: {
  taskId: number;
  projectId: number;
  uploadedById: number;
  fileName: string;
  storageName: string;
  fileSize: number;
  mimeType: string;
}): Promise<TaskAttachment> {
  try {
    const inserted = await db.insert(taskAttachments).values(input).returning();
    const a = inserted[0];
    return {
      id: a.id,
      taskId: a.taskId,
      projectId: a.projectId,
      uploadedById: a.uploadedById,
      fileName: a.fileName,
      storageName: a.storageName,
      fileSize: a.fileSize,
      mimeType: a.mimeType,
      createdAt: toIso(a.createdAt) ?? new Date().toISOString(),
    };
  } catch (error) {
    throw dbError('Failed to create attachment', error);
  }
}

export async function getAttachmentById(id: number) {
  try {
    const rows = await db.select().from(taskAttachments).where(eq(taskAttachments.id, id)).limit(1);
    if (rows.length === 0) return null;
    const a = rows[0];
    return {
      id: a.id,
      taskId: a.taskId,
      projectId: a.projectId,
      uploadedById: a.uploadedById,
      fileName: a.fileName,
      storageName: a.storageName,
      fileSize: a.fileSize,
      mimeType: a.mimeType,
      createdAt: toIso(a.createdAt) ?? new Date().toISOString(),
    };
  } catch (error) {
    throw dbError('Failed to get attachment', error);
  }
}

export async function deleteAttachmentRecord(id: number, profile: Profile) {
  try {
    const rows = await db.select().from(taskAttachments).where(eq(taskAttachments.id, id)).limit(1);
    if (rows.length === 0) return { found: false, forbidden: false, attachment: null as any };
    const a = rows[0];
    const isAdmin = profile.role === 'admin' || profile.role === 'manager';
    if (a.uploadedById !== profile.id && !isAdmin) {
      return { found: true, forbidden: true, attachment: null as any };
    }
    await db.delete(taskAttachments).where(eq(taskAttachments.id, id));
    return {
      found: true,
      forbidden: false,
      attachment: {
        id: a.id,
        taskId: a.taskId,
        projectId: a.projectId,
        uploadedById: a.uploadedById,
        fileName: a.fileName,
        storageName: a.storageName,
        fileSize: a.fileSize,
        mimeType: a.mimeType,
        createdAt: toIso(a.createdAt) ?? new Date().toISOString(),
      },
    };
  } catch (error) {
    throw dbError('Failed to delete attachment', error);
  }
}

export async function listActivityLogsForTask(taskId: number) {
  try {
    const rows = await db
      .select()
      .from(activityLogs)
      .where(eq(activityLogs.taskId, taskId))
      .orderBy(desc(activityLogs.createdAt))
      .limit(50);
    const allProfiles = await db.select().from(profiles);
    const profileMap = new Map(allProfiles.map((p) => [p.id, serializeProfile(p)]));
    return rows.map((l) => ({
      id: l.id,
      projectId: l.projectId,
      taskId: l.taskId,
      actorId: l.actorId,
      action: l.action,
      changes: (l.changes as Record<string, unknown>) ?? {},
      createdAt: toIso(l.createdAt) ?? new Date().toISOString(),
      actor: l.actorId ? profileMap.get(l.actorId) ?? null : null,
    }));
  } catch (error) {
    throw dbError('Failed to list activity logs', error);
  }
}
