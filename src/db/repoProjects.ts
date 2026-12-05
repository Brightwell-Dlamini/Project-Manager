import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from './index.ts';
import { activityLogs, profiles, projectMembers, projects, tasks } from './schema.ts';
import type { Profile, Project, ProjectStatus } from '../types/domain.ts';
import { dbError, toIso, serializeProfile } from './helpers.ts';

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
      db.select().from(tasks).where(and(inArray(tasks.projectId, projectIds), isNull(tasks.deletedAt))),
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
      db.select().from(tasks).where(and(eq(tasks.projectId, projectId), isNull(tasks.deletedAt))),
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
        overdue: taskRows.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < todayStr).length,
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
    const deleted = await db.delete(projects).where(eq(projects.id, projectId)).returning({ id: projects.id });
    return deleted.length > 0;
  } catch (error) {
    throw dbError('Failed to delete project', error);
  }
}
