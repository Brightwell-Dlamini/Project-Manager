import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  activityLogs,
  profiles,
  tasks,
} from './schema.ts';
import type {
  Profile,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '../types/domain.ts';
import { dbError, toIso } from './helpers.ts';
import { hydrateTasks } from './hydrate.ts';
import { listProjectsForUser } from './repoProjects.ts';

export async function listTasksForProject(projectId: number): Promise<TaskItem[]> {
  try {
    const rows = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.projectId, projectId), isNull(tasks.deletedAt)))
      .orderBy(asc(tasks.position), asc(tasks.id));
    return await hydrateTasks(rows);
  } catch (error) {
    throw dbError('Failed to fetch project tasks', error);
  }
}

export async function listTasksForUser(profile: Profile): Promise<TaskItem[]> {
  try {
    const accessibleProjects = await listProjectsForUser(profile);
    const projectIds = accessibleProjects.filter((p) => !p.isArchived).map((p) => p.id);
    if (projectIds.length === 0) return [];

    // Clients see every client-visible task on linked projects (progress board)
    if (profile.role === 'client') {
      const rows = await db
        .select()
        .from(tasks)
        .where(
          and(
            inArray(tasks.projectId, projectIds),
            eq(tasks.clientVisible, true),
            isNull(tasks.deletedAt),
          ),
        )
        .orderBy(asc(tasks.dueDate), desc(tasks.updatedAt));
      return await hydrateTasks(rows);
    }

    const rows = await db
      .select()
      .from(tasks)
      .where(
        and(
          inArray(tasks.projectId, projectIds),
          eq(tasks.assigneeId, profile.id),
          isNull(tasks.deletedAt),
        ),
      )
      .orderBy(asc(tasks.dueDate), desc(tasks.updatedAt));
    return await hydrateTasks(rows);
  } catch (error) {
    throw dbError('Failed to fetch personal tasks', error);
  }
}

/** Project tasks for a client portal view (client_visible only). */
export async function listClientTasksForProject(
  profile: Profile,
  projectId: number,
): Promise<TaskItem[]> {
  if (profile.role !== 'client') {
    return listTasksForProject(projectId);
  }
  try {
    const rows = await db
      .select()
      .from(tasks)
      .where(
        and(
          eq(tasks.projectId, projectId),
          eq(tasks.clientVisible, true),
          isNull(tasks.deletedAt),
        ),
      )
      .orderBy(asc(tasks.position), asc(tasks.id));
    return await hydrateTasks(rows);
  } catch (error) {
    throw dbError('Failed to fetch client project tasks', error);
  }
}

export async function getTaskById(taskId: number): Promise<TaskItem | null> {
  try {
    const rows = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
    if (rows.length === 0 || rows[0].deletedAt) return null;
    const [hydrated] = await hydrateTasks(rows);
    return hydrated ?? null;
  } catch (error) {
    throw dbError('Failed to fetch task', error);
  }
}

export async function createTaskRecord(
  actorId: number,
  input: {
    projectId: number;
    title: string;
    description?: string | null;
    status?: TaskStatus;
    priority?: TaskPriority;
    position?: number;
    assigneeId?: number | null;
    dueDate?: string | null;
    startDate?: string | null;
    blockedByTaskId?: number | null;
    isBlocked?: boolean;
    tags?: string[];
    isMilestone?: boolean;
    clientVisible?: boolean;
  },
): Promise<TaskItem> {
  try {
    const blockedBy = input.blockedByTaskId ?? null;
    const isBlocked = input.isBlocked ?? Boolean(blockedBy);

    const inserted = await db
      .insert(tasks)
      .values({
        projectId: input.projectId,
        title: input.title,
        description: input.description ?? null,
        status: input.status ?? 'todo',
        priority: input.priority ?? 'medium',
        position: input.position ?? 1000,
        assigneeId: input.assigneeId ?? null,
        reporterId: actorId,
        dueDate: input.dueDate ?? null,
        startDate: input.startDate ?? null,
        blockedByTaskId: blockedBy,
        isBlocked,
        tags: input.tags ?? [],
        clientVisible: input.clientVisible !== false,
        isMilestone: input.isMilestone ?? false,
        completedAt: input.status === 'done' ? new Date() : null,
      })
      .returning();

    await db.insert(activityLogs).values({
      projectId: input.projectId,
      taskId: inserted[0].id,
      actorId,
      action: 'task.created',
      changes: { title: input.title },
    });

    const task = await getTaskById(inserted[0].id);
    if (!task) throw new Error('Task created but could not be reloaded');
    return task;
  } catch (error) {
    throw dbError('Failed to create task', error);
  }
}

export async function updateTaskRecord(
  taskId: number,
  actorId: number,
  input: {
    title?: string;
    description?: string | null;
    status?: TaskStatus;
    priority?: TaskPriority;
    position?: number;
    assigneeId?: number | null;
    dueDate?: string | null;
    startDate?: string | null;
    blockedByTaskId?: number | null;
    isBlocked?: boolean;
    tags?: string[];
    isMilestone?: boolean;
    clientVisible?: boolean;
  },
): Promise<{ task: TaskItem } | null> {
  try {
    const existingRows = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
    if (existingRows.length === 0 || existingRows[0].deletedAt) return null;
    const existing = existingRows[0];

    const nextStatus = input.status ?? existing.status;
    const completedAt =
      input.status !== undefined
        ? input.status === 'done'
          ? existing.completedAt ?? new Date()
          : null
        : existing.completedAt;

    // Keep isBlocked in sync when blocker is set/cleared unless explicitly overridden
    let nextIsBlocked = input.isBlocked;
    if (input.blockedByTaskId !== undefined && input.isBlocked === undefined) {
      nextIsBlocked = input.blockedByTaskId != null;
    }

    await db
      .update(tasks)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.position !== undefined ? { position: input.position } : {}),
        ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate || null } : {}),
        ...(input.startDate !== undefined ? { startDate: input.startDate || null } : {}),
        ...(input.blockedByTaskId !== undefined
          ? { blockedByTaskId: input.blockedByTaskId }
          : {}),
        ...(nextIsBlocked !== undefined ? { isBlocked: nextIsBlocked } : {}),
        ...(input.tags !== undefined ? { tags: input.tags } : {}),
        ...(input.isMilestone !== undefined ? { isMilestone: input.isMilestone } : {}),
        ...(input.clientVisible !== undefined ? { clientVisible: input.clientVisible } : {}),
        completedAt,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId));

    const changes: Record<string, unknown> = {};
    if (input.status !== undefined && input.status !== existing.status) {
      changes.status = { from: existing.status, to: input.status };
    }
    if (input.assigneeId !== undefined && input.assigneeId !== existing.assigneeId) {
      changes.assigneeId = { from: existing.assigneeId, to: input.assigneeId };
    }
    if (input.priority !== undefined && input.priority !== existing.priority) {
      changes.priority = { from: existing.priority, to: input.priority };
    }
    if (input.blockedByTaskId !== undefined && input.blockedByTaskId !== existing.blockedByTaskId) {
      changes.blockedByTaskId = { from: existing.blockedByTaskId, to: input.blockedByTaskId };
    }
    if (Object.keys(changes).length > 0) {
      await db.insert(activityLogs).values({
        projectId: existing.projectId,
        taskId,
        actorId,
        action: 'task.updated',
        changes,
      });
    }

    const updated = await getTaskById(taskId);
    if (!updated) return null;
    return { task: updated };
  } catch (error) {
    throw dbError('Failed to update task', error);
  }
}

export async function deleteTaskRecord(taskId: number): Promise<boolean> {
  try {
    const deleted = await db
      .update(tasks)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(tasks.id, taskId), isNull(tasks.deletedAt)))
      .returning({ id: tasks.id });
    return deleted.length > 0;
  } catch (error) {
    throw dbError('Failed to delete task', error);
  }
}
