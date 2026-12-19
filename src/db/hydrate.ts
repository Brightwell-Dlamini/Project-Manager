import { inArray } from 'drizzle-orm';
import { db } from './index.ts';
import { profiles, projects, subtasks, taskAttachments, taskComments, tasks } from './schema.ts';
import type { TaskItem } from '../types/domain.ts';
import { serializeProfile, toIso } from './helpers.ts';

export async function hydrateTasks(taskRows: Array<typeof tasks.$inferSelect>): Promise<TaskItem[]> {
  if (taskRows.length === 0) return [];

  const taskIds = taskRows.map((t) => t.id);
  const projectIds = Array.from(new Set(taskRows.map((t) => t.projectId)));

  const [allProfiles, projectRows, subtaskRows, commentRows, attachmentRows] = await Promise.all([
    db.select().from(profiles),
    db.select().from(projects).where(inArray(projects.id, projectIds)),
    db.select().from(subtasks).where(inArray(subtasks.taskId, taskIds)),
    db
      .select({ id: taskComments.id, taskId: taskComments.taskId })
      .from(taskComments)
      .where(inArray(taskComments.taskId, taskIds)),
    db
      .select({ id: taskAttachments.id, taskId: taskAttachments.taskId })
      .from(taskAttachments)
      .where(inArray(taskAttachments.taskId, taskIds)),
  ]);

  const profileMap = new Map(allProfiles.map((p) => [p.id, serializeProfile(p)]));
  const projectMap = new Map(projectRows.map((p) => [p.id, p.title]));

  return taskRows.map((t) => {
    const tSubs = subtaskRows.filter((s) => s.taskId === t.id);
    const tComments = commentRows.filter((c) => c.taskId === t.id);
    const tAtts = attachmentRows.filter((a) => a.taskId === t.id);

    return {
      id: t.id,
      projectId: t.projectId,
      projectTitle: projectMap.get(t.projectId),
      title: t.title,
      description: t.description,
      status: t.status,
      priority: t.priority,
      position: t.position,
      assigneeId: t.assigneeId,
      reporterId: t.reporterId,
      dueDate: t.dueDate,
      tags: Array.isArray(t.tags) ? t.tags : [],
      clientVisible: t.clientVisible !== false,
      isMilestone: t.isMilestone,
      completedAt: toIso(t.completedAt),
      deletedAt: toIso(t.deletedAt),
      createdAt: toIso(t.createdAt) ?? new Date().toISOString(),
      updatedAt: toIso(t.updatedAt) ?? new Date().toISOString(),
      assignee: t.assigneeId ? profileMap.get(t.assigneeId) ?? null : null,
      reporter: profileMap.get(t.reporterId) ?? null,
      subtaskCount: tSubs.length,
      completedSubtaskCount: tSubs.filter((s) => s.isCompleted).length,
      commentCount: tComments.length,
      attachmentCount: tAtts.length,
    };
  });
}
