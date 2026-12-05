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

export async function getTaskById(taskId: number): Promise<TaskItem | null> {
  try {
    const rows = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, taskId), isNull(tasks.deletedAt)))
      .limit(1);
    if (rows.length === 0) return null;
    const hydrated = await hydrateTasks(rows);
    return hydrated[0] ?? null;
  } catch (error) {
    throw dbError('Failed to fetch task', error);
  }
}

export async function createTaskRecord(
  reporterId: number,
  input: {
    projectId: number;
    title: string;
    description?: string | null;
    status: TaskStatus;
    priority: TaskPriority;
    assigneeId?: number | null;
    dueDate?: string | null;
    tags?: string[];
    isMilestone?: boolean;
  },
): Promise<{ task: TaskItem }> {
  try {
    const maxPos = await db
      .select({ maxPos: sql<number>`coalesce(max(${tasks.position}), 0)` })
      .from(tasks)
      .where(and(eq(tasks.projectId, input.projectId), isNull(tasks.deletedAt)));
    const position = (maxPos[0]?.maxPos ?? 0) + 1000;

    const inserted = await db
      .insert(tasks)
      .values({
        projectId: input.projectId,
        title: input.title,
        description: input.description ?? null,
        status: input.status,
        priority: input.priority,
        position,
        assigneeId: input.assigneeId ?? null,
        reporterId,
        dueDate: input.dueDate || null,
        tags: input.tags ?? [],
        isMilestone: input.isMilestone ?? false,
        completedAt: input.status === 'done' ? new Date() : null,
      })
      .returning();

    const task = inserted[0];
    await db.insert(activityLogs).values({
      projectId: input.projectId,
      taskId: task.id,
      actorId: reporterId,
      action: 'task.created',
      changes: { title: task.title, status: task.status, priority: task.priority },
    });

    const hydrated = await hydrateTasks([task]);
    return { task: hydrated[0] ?? (task as unknown as TaskItem) };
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
    tags?: string[];
    isMilestone?: boolean;
  },
): Promise<{ task: TaskItem } | null> {
  try {
    const existingRows = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, taskId), isNull(tasks.deletedAt)))
      .limit(1);
    if (existingRows.length === 0) return null;
    const existing = existingRows[0];

    const nextStatus = input.status ?? existing.status;
    const completedAt =
      input.status !== undefined
        ? input.status === 'done'
          ? existing.completedAt ?? new Date()
          : null
        : existing.completedAt;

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
        ...(input.tags !== undefined ? { tags: input.tags } : {}),
        ...(input.isMilestone !== undefined ? { isMilestone: input.isMilestone } : {}),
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
