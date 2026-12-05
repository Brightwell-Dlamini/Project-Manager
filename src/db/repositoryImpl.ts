import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db, describeDatabaseError } from './index.ts';
import {
  activityLogs,
  invitations,
  profiles,
  projectMembers,
  projects,
  subtasks,
  taskAttachments,
  taskComments,
  tasks,
  workspaceSettings,
} from './schema.ts';
import type {
  ActivityLog,
  DashboardSummary,
  Profile,
  Project,
  ProjectStatus,
  TaskAttachment,
  TaskComment,
  TaskItem,
  TaskPriority,
  TaskStatus,
  UserRole,
} from '../types/domain.ts';

function dbError(message: string, cause: unknown): Error {
  console.error(message, cause);
  return new Error(describeDatabaseError(cause), { cause });
}

function toIso(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : String(val);
}

function serializeProfile(row: typeof profiles.$inferSelect): Profile {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    avatarUrl: row.avatarUrl,
    department: row.department,
    role: row.role,
    isActive: row.isActive,
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
    updatedAt: toIso(row.updatedAt) ?? new Date().toISOString(),
  };
}

export async function getOrInitWorkspaceSettings() {
  try {
    const existing = await db.select().from(workspaceSettings).limit(1);
    if (existing.length > 0) return existing[0];
    const inserted = await db
      .insert(workspaceSettings)
      .values({
        companyName: 'SM3 Flow',
        requireInvite: false,
        allowedDomains: [],
        departments: ['IT', 'Product', 'Design', 'Operations', 'Marketing', 'Finance', 'Leadership'],
      })
      .returning();
    return inserted[0];
  } catch (error) {
    throw dbError('Failed to load workspace settings', error);
  }
}

export async function updateWorkspaceSettingsRecord(data: {
  companyName?: string;
  requireInvite?: boolean;
  allowedDomains?: string[];
  departments?: string[];
}) {
  try {
    const current = await getOrInitWorkspaceSettings();
    const updated = await db
      .update(workspaceSettings)
      .set({
        ...(data.companyName !== undefined ? { companyName: data.companyName } : {}),
        ...(data.requireInvite !== undefined ? { requireInvite: data.requireInvite } : {}),
        ...(data.allowedDomains !== undefined ? { allowedDomains: data.allowedDomains } : {}),
        ...(data.departments !== undefined ? { departments: data.departments } : {}),
        updatedAt: new Date(),
      })
      .where(eq(workspaceSettings.id, current.id))
      .returning();
    return updated[0];
  } catch (error) {
    throw dbError('Failed to update workspace settings', error);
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

async function hydrateTasks(taskRows: Array<typeof tasks.$inferSelect>): Promise<TaskItem[]> {
  if (taskRows.length === 0) return [];
  const taskIds = taskRows.map((t) => t.id);
  const projectIds = Array.from(new Set(taskRows.map((t) => t.projectId)));
  const [allProfiles, projectRows, subtaskRows, commentRows, attachmentRows] = await Promise.all([
    db.select().from(profiles),
    db.select().from(projects).where(inArray(projects.id, projectIds)),
    db.select().from(subtasks).where(inArray(subtasks.taskId, taskIds)),
    db.select({ id: taskComments.id, taskId: taskComments.taskId }).from(taskComments).where(inArray(taskComments.taskId, taskIds)),
    db.select({ id: taskAttachments.id, taskId: taskAttachments.taskId }).from(taskAttachments).where(inArray(taskAttachments.taskId, taskIds)),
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
      title: t.title,
      description: t.description,
      status: t.status,
      priority: t.priority,
      position: t.position,
      assigneeId: t.assigneeId,
      reporterId: t.reporterId,
      dueDate: t.dueDate,
      tags: (t.tags as string[]) ?? [],
      isMilestone: t.isMilestone,
      completedAt: toIso(t.completedAt),
      deletedAt: toIso(t.deletedAt),
      createdAt: toIso(t.createdAt) ?? new Date().toISOString(),
      updatedAt: toIso(t.updatedAt) ?? new Date().toISOString(),
      assignee: t.assigneeId ? profileMap.get(t.assigneeId) ?? null : null,
      reporter: profileMap.get(t.reporterId) ?? null,
      projectTitle: projectMap.get(t.projectId),
      subtaskCount: tSubs.length,
      completedSubtaskCount: tSubs.filter((s) => s.isCompleted).length,
      commentCount: tComments.length,
      attachmentCount: tAtts.length,
    };
  });
}

// NOTE: Full repository functions beyond soft-delete core will be restored in the next commit.
// Temporary stubs for compile safety:
export async function syncUserProfile(_params: {
  uid: string;
  email: string;
  fullName?: string;
  avatarUrl?: string | null;
}): Promise<{ profile: Profile; deniedReason?: string }> {
  throw new Error('syncUserProfile: full repository restore in progress');
}

export async function canUserAccessProject(profile: Profile, _projectId: number): Promise<boolean> {
  return profile.isActive && (profile.role === 'admin' || profile.role === 'manager');
}

export async function listProjectsForUser(_profile: Profile): Promise<Project[]> {
  return [];
}

export async function getProjectById(_projectId: number): Promise<Project | null> {
  return null;
}

export async function createProjectRecord(_creatorId: number, _input: any): Promise<Project> {
  throw new Error('createProjectRecord: restore in progress');
}

export async function updateProjectRecord(_projectId: number, _actorId: number, _input: any): Promise<Project | null> {
  return null;
}

export async function setProjectMembersRecord(_projectId: number, _actorId: number, _members: any[]): Promise<Project | null> {
  return null;
}

export async function deleteProjectRecord(_projectId: number): Promise<boolean> {
  return false;
}

export async function listTasksForUser(profile: Profile): Promise<TaskItem[]> {
  try {
    const rows = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.assigneeId, profile.id), isNull(tasks.deletedAt)))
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

export async function createTaskRecord(_reporterId: number, _input: any): Promise<{ task: TaskItem }> {
  throw new Error('createTaskRecord: restore in progress');
}

export async function updateTaskRecord(_taskId: number, _actorId: number, _input: any): Promise<{ task: TaskItem } | null> {
  return null;
}

export async function listSubtasksForTask(_taskId: number) { return []; }
export async function createSubtaskRecord(_taskId: number, _input: any) { throw new Error('restore in progress'); }
export async function getSubtaskTaskProject(_subtaskId: number) { return null; }
export async function updateSubtaskRecord(_subtaskId: number, _input: any) { return null; }
export async function deleteSubtaskRecord(_subtaskId: number) { return null; }
export async function listCommentsForTask(_taskId: number) { return []; }
export async function createCommentRecord(_taskId: number, _projectId: number, _authorId: number, _input: any) { throw new Error('restore in progress'); }
export async function deleteCommentRecord(_commentId: number, _profile: Profile) { return { found: false, forbidden: false, projectId: 0, taskId: 0 }; }
export async function listAttachmentsForTask(_taskId: number) { return []; }
export async function createAttachmentRecord(_input: any) { throw new Error('restore in progress'); }
export async function getAttachmentById(_id: number) { return null; }
export async function deleteAttachmentRecord(_id: number, _profile: Profile) { return { found: false, forbidden: false, attachment: null as any }; }
export async function listActivityLogsForTask(_taskId: number) { return []; }
export async function listAllProfiles(): Promise<Profile[]> {
  const rows = await db.select().from(profiles);
  return rows.map(serializeProfile);
}
export async function updateProfileRecord(userId: number, data: Partial<{ role: UserRole; department: string; isActive: boolean; fullName: string }>): Promise<Profile | null> {
  const updated = await db.update(profiles).set({ ...data, updatedAt: new Date() }).where(eq(profiles.id, userId)).returning();
  return updated[0] ? serializeProfile(updated[0]) : null;
}
export async function listInvitationsRecord() { return []; }
export async function createInvitationRecord(_invitedById: number, _input: any) { throw new Error('restore in progress'); }
export async function deleteInvitationRecord(_id: number) { return false; }
export async function getDashboardSummary(_user: Profile): Promise<DashboardSummary> {
  return {
    metrics: { activeProjects: 0, totalTasks: 0, openTasks: 0, overdueTasks: 0, completedTasks: 0, completionRate: 0 },
    pipelineCounts: { backlog: 0, todo: 0, in_progress: 0, review: 0, done: 0 },
    projectHealth: [],
    workload: [],
    recentActivity: [],
    upcomingMilestones: [],
  };
}
