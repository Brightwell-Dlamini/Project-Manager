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
    if (existing.length > 0) {
      return existing[0];
    }
    const inserted = await db
      .insert(workspaceSettings)
      .values({
        companyName: 'SM3 Flow',
        requireInvite: false,
        allowedDomains: [],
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
}) {
  try {
    const current = await getOrInitWorkspaceSettings();
    const updated = await db
      .update(workspaceSettings)
      .set({
        ...(data.companyName !== undefined ? { companyName: data.companyName } : {}),
        ...(data.requireInvite !== undefined ? { requireInvite: data.requireInvite } : {}),
        ...(data.allowedDomains !== undefined ? { allowedDomains: data.allowedDomains } : {}),
        updatedAt: new Date(),
      })
      .where(eq(workspaceSettings.id, current.id))
      .returning();
    return updated[0];
  } catch (error) {
    throw dbError('Failed to update workspace settings', error);
  }
}

export async function syncUserProfile(params: {
  uid: string;
  email: string;
  fullName?: string;
  avatarUrl?: string | null;
}): Promise<{ profile: Profile; deniedReason?: string }> {
  try {
    const normalizedEmail = params.email.trim().toLowerCase();
    const existing = await db
      .select()
      .from(profiles)
      .where(eq(profiles.uid, params.uid))
      .limit(1);

    if (existing.length > 0) {
      const current = existing[0];
      if (!current.isActive) {
        return {
          profile: serializeProfile(current),
          deniedReason: 'Your workspace account has been deactivated by an administrator.',
        };
      }
      const nextName =
        current.fullName && current.fullName.trim().length > 0
          ? current.fullName
          : params.fullName || normalizedEmail.split('@')[0];
      const nextAvatar = params.avatarUrl ?? current.avatarUrl;
      if (nextName !== current.fullName || nextAvatar !== current.avatarUrl || current.email !== normalizedEmail) {
        const updated = await db
          .update(profiles)
          .set({
            email: normalizedEmail,
            fullName: nextName,
            avatarUrl: nextAvatar,
            updatedAt: new Date(),
          })
          .where(eq(profiles.id, current.id))
          .returning();
        return { profile: serializeProfile(updated[0]) };
      }
      return { profile: serializeProfile(current) };
    }

    // Check if an existing profile has the same email (edge case if UID changed)
    const byEmail = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, normalizedEmail))
      .limit(1);

    if (byEmail.length > 0) {
      const updated = await db
        .update(profiles)
        .set({
          uid: params.uid,
          avatarUrl: params.avatarUrl ?? byEmail[0].avatarUrl,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, byEmail[0].id))
        .returning();
      const prof = serializeProfile(updated[0]);
      if (!prof.isActive) {
        return {
          profile: prof,
          deniedReason: 'Your workspace account has been deactivated by an administrator.',
        };
      }
      return { profile: prof };
    }

    // First-time signup flow
    const countRes = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(profiles);
    const isFirstUser = (countRes[0]?.count ?? 0) === 0;

    let assignedRole: UserRole = isFirstUser ? 'admin' : 'member';
    let assignedDepartment = isFirstUser ? 'Leadership' : 'Engineering';

    if (!isFirstUser) {
      const settings = await getOrInitWorkspaceSettings();
      const inviteRows = await db
        .select()
        .from(invitations)
        .where(and(eq(invitations.email, normalizedEmail), isNull(invitations.acceptedAt)))
        .limit(1);

      const invite = inviteRows[0];
      const isValidInvite = invite && new Date(invite.expiresAt) > new Date();

      const emailDomain = normalizedEmail.split('@')[1] ?? '';
      const domainAllowed =
        settings.allowedDomains.length > 0 &&
        settings.allowedDomains.some((d) => d.toLowerCase() === emailDomain);

      if (isValidInvite) {
        assignedRole = invite.role;
        assignedDepartment = invite.department;
        await db
          .update(invitations)
          .set({ acceptedAt: new Date() })
          .where(eq(invitations.id, invite.id));
      } else if (settings.requireInvite && !domainAllowed) {
        return {
          profile: {
            id: 0,
            uid: params.uid,
            email: normalizedEmail,
            fullName: params.fullName || '',
            avatarUrl: params.avatarUrl ?? null,
            department: '',
            role: 'member',
            isActive: false,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          deniedReason: 'Access restricted: an administrator invitation is required to join this workspace.',
        };
      } else if (settings.allowedDomains.length > 0 && !domainAllowed) {
        return {
          profile: {
            id: 0,
            uid: params.uid,
            email: normalizedEmail,
            fullName: params.fullName || '',
            avatarUrl: params.avatarUrl ?? null,
            department: '',
            role: 'member',
            isActive: false,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          deniedReason: 'Access restricted to approved company email domains or invited users.',
        };
      }
    }

    const fallbackName =
      params.fullName && params.fullName.trim().length > 0
        ? params.fullName.trim()
        : normalizedEmail.split('@')[0];

    const inserted = await db
      .insert(profiles)
      .values({
        uid: params.uid,
        email: normalizedEmail,
        fullName: fallbackName,
        avatarUrl: params.avatarUrl ?? null,
        department: assignedDepartment,
        role: assignedRole,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: profiles.uid,
        set: {
          email: normalizedEmail,
          updatedAt: new Date(),
        },
      })
      .returning();

    return { profile: serializeProfile(inserted[0]) };
  } catch (error) {
    throw dbError('Failed to synchronize user profile', error);
  }
}

export async function canUserAccessProject(profile: Profile, projectId: number): Promise<boolean> {
  if (!profile.isActive) return false;
  if (profile.role === 'admin' || profile.role === 'manager') return true;
  try {
    const member = await db
      .select({ id: projectMembers.id })
      .from(projectMembers)
      .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, profile.id)))
      .limit(1);
    return member.length > 0;
  } catch (error) {
    throw dbError('Failed to verify project access', error);
  }
}

export async function listProjectsForUser(profile: Profile): Promise<Project[]> {
  try {
    let projectRows: Array<typeof projects.$inferSelect>;
    if (profile.role === 'admin' || profile.role === 'manager') {
      projectRows = await db.select().from(projects).orderBy(desc(projects.updatedAt));
    } else {
      const memberships = await db
        .select({ projectId: projectMembers.projectId })
        .from(projectMembers)
        .where(eq(projectMembers.userId, profile.id));
      const ids = memberships.map((m) => m.projectId);
      if (ids.length === 0) return [];
      projectRows = await db
        .select()
        .from(projects)
        .where(inArray(projects.id, ids))
        .orderBy(desc(projects.updatedAt));
    }

    if (projectRows.length === 0) return [];

    const projectIds = projectRows.map((p) => p.id);
    const [memberRows, taskRows, allProfiles] = await Promise.all([
      db.select().from(projectMembers).where(inArray(projectMembers.projectId, projectIds)),
      db.select().from(tasks).where(inArray(tasks.projectId, projectIds)),
      db.select().from(profiles),
    ]);

    const profileMap = new Map(allProfiles.map((p) => [p.id, serializeProfile(p)]));
    const todayStr = new Date().toISOString().slice(0, 10);

    return projectRows.map((proj) => {
      const members = memberRows
        .filter((m) => m.projectId === proj.id)
        .map((m) => ({
          id: m.id,
          projectId: m.projectId,
          userId: m.userId,
          projectRole: m.projectRole as 'lead' | 'contributor' | 'viewer',
          assignedById: m.assignedById,
          createdAt: toIso(m.createdAt) ?? new Date().toISOString(),
          user: profileMap.get(m.userId),
        }));

      const pTasks = taskRows.filter((t) => t.projectId === proj.id);
      const doneCount = pTasks.filter((t) => t.status === 'done').length;
      const overdueCount = pTasks.filter(
        (t) => t.status !== 'done' && t.dueDate && t.dueDate < todayStr,
      ).length;

      return {
        id: proj.id,
        title: proj.title,
        description: proj.description,
        department: proj.department,
        status: proj.status,
        isArchived: proj.isArchived,
        archivedAt: toIso(proj.archivedAt),
        startDate: proj.startDate,
        endDate: proj.endDate,
        createdById: proj.createdById,
        createdAt: toIso(proj.createdAt) ?? new Date().toISOString(),
        updatedAt: toIso(proj.updatedAt) ?? new Date().toISOString(),
        members,
        taskStats: {
          total: pTasks.length,
          done: doneCount,
          overdue: overdueCount,
        },
      };
    });
  } catch (error) {
    throw dbError('Failed to fetch projects', error);
  }
}

export async function getProjectById(projectId: number): Promise<Project | null> {
  try {
    const rows = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    if (rows.length === 0) return null;
    const proj = rows[0];

    const [memberRows, taskRows, allProfiles] = await Promise.all([
      db.select().from(projectMembers).where(eq(projectMembers.projectId, projectId)),
      db.select().from(tasks).where(eq(tasks.projectId, projectId)),
      db.select().from(profiles),
    ]);

    const profileMap = new Map(allProfiles.map((p) => [p.id, serializeProfile(p)]));
    const todayStr = new Date().toISOString().slice(0, 10);

    return {
      id: proj.id,
      title: proj.title,
      description: proj.description,
      department: proj.department,
      status: proj.status,
      isArchived: proj.isArchived,
      archivedAt: toIso(proj.archivedAt),
      startDate: proj.startDate,
      endDate: proj.endDate,
      createdById: proj.createdById,
      createdAt: toIso(proj.createdAt) ?? new Date().toISOString(),
      updatedAt: toIso(proj.updatedAt) ?? new Date().toISOString(),
      members: memberRows.map((m) => ({
        id: m.id,
        projectId: m.projectId,
        userId: m.userId,
        projectRole: m.projectRole as 'lead' | 'contributor' | 'viewer',
        assignedById: m.assignedById,
        createdAt: toIso(m.createdAt) ?? new Date().toISOString(),
        user: profileMap.get(m.userId),
      })),
      taskStats: {
        total: taskRows.length,
        done: taskRows.filter((t) => t.status === 'done').length,
        overdue: taskRows.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < todayStr)
          .length,
      },
    };
  } catch (error) {
    throw dbError('Failed to fetch project details', error);
  }
}

export async function createProjectRecord(
  creatorId: number,
  input: {
    title: string;
    description?: string | null;
    department: string;
    status: ProjectStatus;
    startDate?: string | null;
    endDate?: string | null;
    memberIds?: number[];
  },
): Promise<Project> {
  try {
    const inserted = await db
      .insert(projects)
      .values({
        title: input.title,
        description: input.description ?? null,
        department: input.department,
        status: input.status,
        startDate: input.startDate || null,
        endDate: input.endDate || null,
        createdById: creatorId,
      })
      .returning();

    const project = inserted[0];
    const uniqueMemberIds = Array.from(new Set([creatorId, ...(input.memberIds ?? [])]));
    if (uniqueMemberIds.length > 0) {
      await db.insert(projectMembers).values(
        uniqueMemberIds.map((userId) => ({
          projectId: project.id,
          userId,
          projectRole: userId === creatorId ? 'lead' : 'contributor',
          assignedById: creatorId,
        })),
      );
    }

    await db.insert(activityLogs).values({
      projectId: project.id,
      actorId: creatorId,
      action: 'project.created',
      changes: { title: project.title, department: project.department },
    });

    const full = await getProjectById(project.id);
    if (!full) throw new Error('Created project not found');
    return full;
  } catch (error) {
    throw dbError('Failed to create project', error);
  }
}

export async function updateProjectRecord(
  projectId: number,
  actorId: number,
  input: {
    title?: string;
    description?: string | null;
    department?: string;
    status?: ProjectStatus;
    isArchived?: boolean;
    startDate?: string | null;
    endDate?: string | null;
  },
): Promise<Project | null> {
  try {
    const existingRows = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    if (existingRows.length === 0) return null;
    const existing = existingRows[0];

    const nextArchived = input.isArchived ?? existing.isArchived;
    const archivedAt =
      input.isArchived !== undefined
        ? input.isArchived
          ? new Date()
          : null
        : existing.archivedAt;

    await db
      .update(projects)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.department !== undefined ? { department: input.department } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        isArchived: nextArchived,
        archivedAt,
        ...(input.startDate !== undefined ? { startDate: input.startDate || null } : {}),
        ...(input.endDate !== undefined ? { endDate: input.endDate || null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(projects.id, projectId));

    if (input.isArchived !== undefined && input.isArchived !== existing.isArchived) {
      await db.insert(activityLogs).values({
        projectId,
        actorId,
        action: input.isArchived ? 'project.archived' : 'project.restored',
        changes: { title: input.title ?? existing.title },
      });
    } else if (input.status !== undefined && input.status !== existing.status) {
      await db.insert(activityLogs).values({
        projectId,
        actorId,
        action: 'project.status_changed',
        changes: { status: { from: existing.status, to: input.status } },
      });
    }

    return await getProjectById(projectId);
  } catch (error) {
    throw dbError('Failed to update project', error);
  }
}

export async function setProjectMembersRecord(
  projectId: number,
  actorId: number,
  members: Array<{ userId: number; projectRole: 'lead' | 'contributor' | 'viewer' }>,
): Promise<Project | null> {
  try {
    await db.delete(projectMembers).where(eq(projectMembers.projectId, projectId));
    if (members.length > 0) {
      await db.insert(projectMembers).values(
        members.map((m) => ({
          projectId,
          userId: m.userId,
          projectRole: m.projectRole,
          assignedById: actorId,
        })),
      );
    }
    return await getProjectById(projectId);
  } catch (error) {
    throw dbError('Failed to update project members', error);
  }
}

export async function deleteProjectRecord(projectId: number): Promise<boolean> {
  try {
    const deleted = await db
      .delete(projects)
      .where(eq(projects.id, projectId))
      .returning({ id: projects.id });
    return deleted.length > 0;
  } catch (error) {
    throw dbError('Failed to delete project', error);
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
      isMilestone: t.isMilestone,
      completedAt: toIso(t.completedAt),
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

export async function listTasksForProject(projectId: number): Promise<TaskItem[]> {
  try {
    const rows = await db
      .select()
      .from(tasks)
      .where(eq(tasks.projectId, projectId))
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
      .where(and(inArray(tasks.projectId, projectIds), eq(tasks.assigneeId, profile.id)))
      .orderBy(asc(tasks.dueDate), desc(tasks.updatedAt));
    return await hydrateTasks(rows);
  } catch (error) {
    throw dbError('Failed to fetch personal tasks', error);
  }
}

export async function getTaskById(taskId: number): Promise<TaskItem | null> {
  try {
    const rows = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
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
): Promise<{ task: TaskItem; activity: ActivityLog }> {
  try {
    const maxPosRows = await db
      .select({ maxPos: sql<number>`coalesce(max(${tasks.position}), 0)` })
      .from(tasks)
      .where(and(eq(tasks.projectId, input.projectId), eq(tasks.status, input.status)));
    const nextPos = (maxPosRows[0]?.maxPos ?? 0) + 1000;

    const inserted = await db
      .insert(tasks)
      .values({
        projectId: input.projectId,
        title: input.title,
        description: input.description ?? null,
        status: input.status,
        priority: input.priority,
        position: nextPos,
        assigneeId: input.assigneeId ?? null,
        reporterId,
        dueDate: input.dueDate || null,
        tags: input.tags ?? [],
        isMilestone: input.isMilestone ?? false,
        completedAt: input.status === 'done' ? new Date() : null,
      })
      .returning();

    const created = inserted[0];

    const logInserted = await db
      .insert(activityLogs)
      .values({
        projectId: created.projectId,
        taskId: created.id,
        actorId: reporterId,
        action: 'task.created',
        changes: {
          title: created.title,
          status: created.status,
          priority: created.priority,
        },
      })
      .returning();

    const [hydrated] = await hydrateTasks([created]);
    const actorRows = await db.select().from(profiles).where(eq(profiles.id, reporterId)).limit(1);
    const activity: ActivityLog = {
      id: logInserted[0].id,
      projectId: logInserted[0].projectId,
      taskId: logInserted[0].taskId,
      actorId: logInserted[0].actorId,
      action: logInserted[0].action,
      changes: logInserted[0].changes,
      createdAt: toIso(logInserted[0].createdAt) ?? new Date().toISOString(),
      actor: actorRows[0] ? serializeProfile(actorRows[0]) : null,
      taskTitle: created.title,
    };

    return { task: hydrated, activity };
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
): Promise<{ task: TaskItem; activity: ActivityLog | null } | null> {
  try {
    const existingRows = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
    if (existingRows.length === 0) return null;
    const existing = existingRows[0];

    const nextStatus = input.status ?? existing.status;
    let nextCompletedAt = existing.completedAt;
    if (nextStatus === 'done' && existing.status !== 'done') {
      nextCompletedAt = new Date();
    } else if (nextStatus !== 'done') {
      nextCompletedAt = null;
    }

    const updatedRows = await db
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
        completedAt: nextCompletedAt,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId))
      .returning();

    const updated = updatedRows[0];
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
    if (input.dueDate !== undefined && (input.dueDate || null) !== existing.dueDate) {
      changes.dueDate = { from: existing.dueDate, to: input.dueDate || null };
    }
    if (input.title !== undefined && input.title !== existing.title) {
      changes.title = { from: existing.title, to: input.title };
    }

    let activity: ActivityLog | null = null;
    const keys = Object.keys(changes);
    if (keys.length > 0) {
      let action = 'task.updated';
      if (keys.length === 1) {
        if (keys[0] === 'status') action = 'task.status_changed';
        else if (keys[0] === 'assigneeId') action = 'task.reassigned';
        else if (keys[0] === 'dueDate') action = 'task.due_date_changed';
        else if (keys[0] === 'priority') action = 'task.priority_changed';
      }

      const logInserted = await db
        .insert(activityLogs)
        .values({
          projectId: updated.projectId,
          taskId: updated.id,
          actorId,
          action,
          changes,
        })
        .returning();

      const actorRows = await db.select().from(profiles).where(eq(profiles.id, actorId)).limit(1);
      activity = {
        id: logInserted[0].id,
        projectId: logInserted[0].projectId,
        taskId: logInserted[0].taskId,
        actorId: logInserted[0].actorId,
        action: logInserted[0].action,
        changes: logInserted[0].changes,
        createdAt: toIso(logInserted[0].createdAt) ?? new Date().toISOString(),
        actor: actorRows[0] ? serializeProfile(actorRows[0]) : null,
        taskTitle: updated.title,
      };
    }

    const [hydrated] = await hydrateTasks([updated]);
    return { task: hydrated, activity };
  } catch (error) {
    throw dbError('Failed to update task', error);
  }
}

export async function deleteTaskRecord(taskId: number): Promise<boolean> {
  try {
    const deleted = await db
      .delete(tasks)
      .where(eq(tasks.id, taskId))
      .returning({ id: tasks.id });
    return deleted.length > 0;
  } catch (error) {
    throw dbError('Failed to delete task', error);
  }
}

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

    await db.insert(subtasks).values({
      taskId,
      title: input.title,
      assigneeId: input.assigneeId ?? null,
      position,
    });
    return await listSubtasksForTask(taskId);
  } catch (error) {
    throw dbError('Failed to create subtask', error);
  }
}

export async function getSubtaskTaskProject(
  subtaskId: number,
): Promise<{ taskId: number; projectId: number } | null> {
  try {
    const rows = await db
      .select({ taskId: subtasks.taskId, projectId: tasks.projectId })
      .from(subtasks)
      .innerJoin(tasks, eq(subtasks.taskId, tasks.id))
      .where(eq(subtasks.id, subtaskId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    throw dbError('Failed to look up subtask project', error);
  }
}

export async function updateSubtaskRecord(
  subtaskId: number,
  input: { title?: string; isCompleted?: boolean; position?: number },
) {
  try {
    const rows = await db.select().from(subtasks).where(eq(subtasks.id, subtaskId)).limit(1);
    if (rows.length === 0) return null;
    await db
      .update(subtasks)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.isCompleted !== undefined ? { isCompleted: input.isCompleted } : {}),
        ...(input.position !== undefined ? { position: input.position } : {}),
        updatedAt: new Date(),
      })
      .where(eq(subtasks.id, subtaskId));
    return { taskId: rows[0].taskId, subtasks: await listSubtasksForTask(rows[0].taskId) };
  } catch (error) {
    throw dbError('Failed to update subtask', error);
  }
}

export async function deleteSubtaskRecord(subtaskId: number) {
  try {
    const rows = await db
      .delete(subtasks)
      .where(eq(subtasks.id, subtaskId))
      .returning({ taskId: subtasks.taskId });
    if (rows.length === 0) return null;
    return { taskId: rows[0].taskId, subtasks: await listSubtasksForTask(rows[0].taskId) };
  } catch (error) {
    throw dbError('Failed to delete subtask', error);
  }
}

export async function listCommentsForTask(taskId: number): Promise<TaskComment[]> {
  try {
    const [rows, allProfiles] = await Promise.all([
      db
        .select()
        .from(taskComments)
        .where(eq(taskComments.taskId, taskId))
        .orderBy(asc(taskComments.createdAt)),
      db.select().from(profiles),
    ]);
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
    throw dbError('Failed to load comments', error);
  }
}

export async function createCommentRecord(
  taskId: number,
  projectId: number,
  authorId: number,
  input: { body: string; mentionedUserIds: number[] },
): Promise<{ comment: TaskComment; activity: ActivityLog }> {
  try {
    const inserted = await db
      .insert(taskComments)
      .values({
        taskId,
        authorId,
        body: input.body,
        mentionedUserIds: input.mentionedUserIds,
      })
      .returning();

    const commentRow = inserted[0];
    const [authorRows, taskRows] = await Promise.all([
      db.select().from(profiles).where(eq(profiles.id, authorId)).limit(1),
      db.select({ title: tasks.title }).from(tasks).where(eq(tasks.id, taskId)).limit(1),
    ]);

    const logInserted = await db
      .insert(activityLogs)
      .values({
        projectId,
        taskId,
        actorId: authorId,
        action: 'comment.added',
        changes: {
          preview: input.body.slice(0, 120),
          mentionedUserIds: input.mentionedUserIds,
        },
      })
      .returning();

    const author = authorRows[0] ? serializeProfile(authorRows[0]) : undefined;

    return {
      comment: {
        id: commentRow.id,
        taskId: commentRow.taskId,
        authorId: commentRow.authorId,
        body: commentRow.body,
        mentionedUserIds: Array.isArray(commentRow.mentionedUserIds)
          ? commentRow.mentionedUserIds
          : [],
        createdAt: toIso(commentRow.createdAt) ?? new Date().toISOString(),
        updatedAt: toIso(commentRow.updatedAt) ?? new Date().toISOString(),
        author,
      },
      activity: {
        id: logInserted[0].id,
        projectId: logInserted[0].projectId,
        taskId: logInserted[0].taskId,
        actorId: logInserted[0].actorId,
        action: logInserted[0].action,
        changes: logInserted[0].changes,
        createdAt: toIso(logInserted[0].createdAt) ?? new Date().toISOString(),
        actor: author ?? null,
        taskTitle: taskRows[0]?.title ?? null,
      },
    };
  } catch (error) {
    throw dbError('Failed to post comment', error);
  }
}

export async function deleteCommentRecord(commentId: number, requester: Profile) {
  try {
    const existing = await db
      .select()
      .from(taskComments)
      .where(eq(taskComments.id, commentId))
      .limit(1);
    if (existing.length === 0) return { found: false as const };

    const comment = existing[0];
    const taskRows = await db
      .select({ projectId: tasks.projectId })
      .from(tasks)
      .where(eq(tasks.id, comment.taskId))
      .limit(1);
    const projectId = taskRows[0]?.projectId;
    if (!projectId) return { found: false as const };

    const canAccess = await canUserAccessProject(requester, projectId);
    if (
      !canAccess ||
      (comment.authorId !== requester.id &&
        requester.role !== 'admin' &&
        requester.role !== 'manager')
    ) {
      return { found: true as const, forbidden: true as const };
    }

    await db.delete(taskComments).where(eq(taskComments.id, commentId));
    return { found: true as const, forbidden: false as const, taskId: comment.taskId, projectId };
  } catch (error) {
    throw dbError('Failed to delete comment', error);
  }
}

export async function listAttachmentsForTask(taskId: number): Promise<TaskAttachment[]> {
  try {
    const [rows, allProfiles] = await Promise.all([
      db
        .select()
        .from(taskAttachments)
        .where(eq(taskAttachments.taskId, taskId))
        .orderBy(desc(taskAttachments.createdAt)),
      db.select().from(profiles),
    ]);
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
    throw dbError('Failed to load attachments', error);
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
    const row = inserted[0];
    const uploaderRows = await db
      .select()
      .from(profiles)
      .where(eq(profiles.id, input.uploadedById))
      .limit(1);

    await db.insert(activityLogs).values({
      projectId: input.projectId,
      taskId: input.taskId,
      actorId: input.uploadedById,
      action: 'attachment.added',
      changes: { fileName: input.fileName },
    });

    return {
      id: row.id,
      taskId: row.taskId,
      projectId: row.projectId,
      uploadedById: row.uploadedById,
      fileName: row.fileName,
      storageName: row.storageName,
      fileSize: row.fileSize,
      mimeType: row.mimeType,
      createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
      uploader: uploaderRows[0] ? serializeProfile(uploaderRows[0]) : undefined,
    };
  } catch (error) {
    throw dbError('Failed to save attachment metadata', error);
  }
}

export async function getAttachmentById(attachmentId: number) {
  try {
    const rows = await db
      .select()
      .from(taskAttachments)
      .where(eq(taskAttachments.id, attachmentId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    throw dbError('Failed to look up attachment', error);
  }
}

export async function deleteAttachmentRecord(attachmentId: number, requester: Profile) {
  try {
    const existing = await getAttachmentById(attachmentId);
    if (!existing) return { found: false as const };
    if (
      existing.uploadedById !== requester.id &&
      requester.role !== 'admin' &&
      requester.role !== 'manager'
    ) {
      return { found: true as const, forbidden: true as const };
    }
    await db.delete(taskAttachments).where(eq(taskAttachments.id, attachmentId));
    return {
      found: true as const,
      forbidden: false as const,
      attachment: existing,
    };
  } catch (error) {
    throw dbError('Failed to delete attachment', error);
  }
}

export async function listActivityLogsForTask(taskId: number): Promise<ActivityLog[]> {
  try {
    const [rows, allProfiles] = await Promise.all([
      db
        .select()
        .from(activityLogs)
        .where(eq(activityLogs.taskId, taskId))
        .orderBy(desc(activityLogs.createdAt))
        .limit(60),
      db.select().from(profiles),
    ]);
    const profileMap = new Map(allProfiles.map((p) => [p.id, serializeProfile(p)]));

    return rows.map((l) => ({
      id: l.id,
      projectId: l.projectId,
      taskId: l.taskId,
      actorId: l.actorId,
      action: l.action,
      changes: l.changes,
      createdAt: toIso(l.createdAt) ?? new Date().toISOString(),
      actor: l.actorId ? profileMap.get(l.actorId) ?? null : null,
    }));
  } catch (error) {
    throw dbError('Failed to load task activity', error);
  }
}

export async function listAllProfiles(): Promise<Profile[]> {
  try {
    const rows = await db.select().from(profiles).orderBy(asc(profiles.fullName));
    return rows.map(serializeProfile);
  } catch (error) {
    throw dbError('Failed to load team directory', error);
  }
}

export async function updateProfileRecord(
  targetId: number,
  input: {
    role?: UserRole;
    department?: string;
    isActive?: boolean;
    fullName?: string;
  },
): Promise<Profile | null> {
  try {
    const updated = await db
      .update(profiles)
      .set({
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.department !== undefined ? { department: input.department } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, targetId))
      .returning();

    return updated[0] ? serializeProfile(updated[0]) : null;
  } catch (error) {
    throw dbError('Failed to update team member', error);
  }
}

export async function listInvitationsRecord() {
  try {
    const rows = await db.select().from(invitations).orderBy(desc(invitations.createdAt));
    return rows.map((inv) => ({
      id: inv.id,
      email: inv.email,
      role: inv.role,
      department: inv.department,
      invitedById: inv.invitedById,
      acceptedAt: toIso(inv.acceptedAt),
      expiresAt: toIso(inv.expiresAt) ?? new Date().toISOString(),
      createdAt: toIso(inv.createdAt) ?? new Date().toISOString(),
    }));
  } catch (error) {
    throw dbError('Failed to load invitations', error);
  }
}

export async function createInvitationRecord(
  invitedById: number,
  input: { email: string; role: UserRole; department: string },
) {
  try {
    const normalizedEmail = input.email.trim().toLowerCase();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const inserted = await db
      .insert(invitations)
      .values({
        email: normalizedEmail,
        role: input.role,
        department: input.department,
        invitedById,
        expiresAt,
      })
      .onConflictDoUpdate({
        target: invitations.email,
        set: {
          role: input.role,
          department: input.department,
          invitedById,
          acceptedAt: null,
          expiresAt,
        },
      })
      .returning();

    const inv = inserted[0];
    return {
      id: inv.id,
      email: inv.email,
      role: inv.role,
      department: inv.department,
      invitedById: inv.invitedById,
      acceptedAt: toIso(inv.acceptedAt),
      expiresAt: toIso(inv.expiresAt) ?? new Date().toISOString(),
      createdAt: toIso(inv.createdAt) ?? new Date().toISOString(),
    };
  } catch (error) {
    throw dbError('Failed to create invitation', error);
  }
}

export async function deleteInvitationRecord(invitationId: number): Promise<boolean> {
  try {
    const deleted = await db
      .delete(invitations)
      .where(eq(invitations.id, invitationId))
      .returning({ id: invitations.id });
    return deleted.length > 0;
  } catch (error) {
    throw dbError('Failed to revoke invitation', error);
  }
}

export async function getDashboardSummary(user: Profile): Promise<DashboardSummary> {
  try {
    const accessibleProjects = await listProjectsForUser(user);
    const nonArchivedProjects = accessibleProjects.filter((p) => !p.isArchived);
    const projectIds = nonArchivedProjects.map((p) => p.id);
    const todayStr = new Date().toISOString().slice(0, 10);

    const [allTasksRaw, allProfilesRaw, recentLogRows] = await Promise.all([
      projectIds.length > 0
        ? db.select().from(tasks).where(inArray(tasks.projectId, projectIds))
        : Promise.resolve([]),
      db.select().from(profiles).where(eq(profiles.isActive, true)).orderBy(asc(profiles.fullName)),
      projectIds.length > 0
        ? db
            .select()
            .from(activityLogs)
            .where(inArray(activityLogs.projectId, projectIds))
            .orderBy(desc(activityLogs.createdAt))
            .limit(15)
        : Promise.resolve([]),
    ]);

    const totalTasks = allTasksRaw.length;
    const completedTasks = allTasksRaw.filter((t) => t.status === 'done').length;
    const openTasks = totalTasks - completedTasks;
    const overdueTasks = allTasksRaw.filter(
      (t) => t.status !== 'done' && t.dueDate && t.dueDate < todayStr,
    ).length;
    const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    const projectHealth = nonArchivedProjects.map((proj) => {
      const pTasks = allTasksRaw.filter((t) => t.projectId === proj.id);
      const pDone = pTasks.filter((t) => t.status === 'done').length;
      const pOverdue = pTasks.filter(
        (t) => t.status !== 'done' && t.dueDate && t.dueDate < todayStr,
      ).length;
      const pRate = pTasks.length > 0 ? Math.round((pDone / pTasks.length) * 100) : 0;

      let health: 'on_track' | 'at_risk' | 'delayed' = 'on_track';
      if (pOverdue >= 3 || (proj.endDate && proj.endDate < todayStr && proj.status !== 'completed')) {
        health = 'delayed';
      } else if (pOverdue > 0 || proj.status === 'on_hold') {
        health = 'at_risk';
      }

      return {
        id: proj.id,
        title: proj.title,
        department: proj.department,
        status: proj.status,
        endDate: proj.endDate,
        totalTasks: pTasks.length,
        doneTasks: pDone,
        overdueTasks: pOverdue,
        completionRate: pRate,
        health,
      };
    });

    const workload = allProfilesRaw.map((member) => {
      const mTasks = allTasksRaw.filter((t) => t.assigneeId === member.id);
      const mOpen = mTasks.filter((t) => t.status !== 'done');
      const mDone = mTasks.filter((t) => t.status === 'done').length;
      const urgentOrHigh = mOpen.filter(
        (t) => t.priority === 'urgent' || t.priority === 'high',
      ).length;
      const mOverdue = mOpen.filter((t) => t.dueDate && t.dueDate < todayStr).length;

      return {
        userId: member.id,
        fullName: member.fullName || member.email,
        email: member.email,
        department: member.department,
        avatarUrl: member.avatarUrl,
        openTasks: mOpen.length,
        urgentOrHigh,
        overdueTasks: mOverdue,
        doneTasks: mDone,
      };
    });

    const profileMap = new Map(allProfilesRaw.map((p) => [p.id, serializeProfile(p)]));
    const taskTitleMap = new Map(allTasksRaw.map((t) => [t.id, t.title]));

    const recentActivity: ActivityLog[] = recentLogRows.map((l) => ({
      id: l.id,
      projectId: l.projectId,
      taskId: l.taskId,
      actorId: l.actorId,
      action: l.action,
      changes: l.changes,
      createdAt: toIso(l.createdAt) ?? new Date().toISOString(),
      actor: l.actorId ? profileMap.get(l.actorId) ?? null : null,
      taskTitle: l.taskId ? taskTitleMap.get(l.taskId) ?? null : null,
    }));

    const milestoneOrOverdueRaw = allTasksRaw
      .filter((t) => t.status !== 'done' && (t.isMilestone || (t.dueDate && t.dueDate <= todayStr)))
      .sort((a, b) => (a.dueDate ?? '9999-99-99').localeCompare(b.dueDate ?? '9999-99-99'))
      .slice(0, 8);

    const upcomingMilestones = await hydrateTasks(milestoneOrOverdueRaw);

    const pipelineCounts: Record<TaskStatus, number> = {
      backlog: 0,
      todo: 0,
      in_progress: 0,
      review: 0,
      done: 0,
    };
    for (const t of allTasksRaw) {
      pipelineCounts[t.status] = (pipelineCounts[t.status] ?? 0) + 1;
    }

    return {
      metrics: {
        activeProjects: nonArchivedProjects.filter((p) => p.status === 'active').length,
        totalTasks,
        openTasks,
        overdueTasks,
        completedTasks,
        completionRate,
      },
      pipelineCounts,
      projectHealth,
      workload,
      recentActivity,
      upcomingMilestones,
    };
  } catch (error) {
    throw dbError('Failed to compute dashboard summary', error);
  }
}
