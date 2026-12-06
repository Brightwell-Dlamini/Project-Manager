import { and, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import { profiles, projectMembers, projects, tasks } from './schema.ts';
import type { Profile, Project, ProjectStatus } from '../types/domain.ts';
import { dbError, toIso, serializeProfile } from './helpers.ts';

export async function canUserAccessProject(profile: Profile, projectId: number): Promise<boolean> {
  if (profile.role === 'admin') return true;
  try {
    const membership = await db
      .select({ id: projectMembers.id })
      .from(projectMembers)
      .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, profile.id)))
      .limit(1);
    if (membership.length > 0) return true;
    const owned = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.createdById, profile.id)))
      .limit(1);
    return owned.length > 0;
  } catch (error) {
    throw dbError('Failed to check project access', error);
  }
}

export async function listProjectsForUser(profile: Profile): Promise<Project[]> {
  try {
    let projectRows: (typeof projects.$inferSelect)[];
    if (profile.role === 'admin') {
      projectRows = await db.select().from(projects);
    } else {
      const memberRows = await db
        .select({ projectId: projectMembers.projectId })
        .from(projectMembers)
        .where(eq(projectMembers.userId, profile.id));
      const memberIds = memberRows.map((r) => r.projectId);
      const owned = await db.select().from(projects).where(eq(projects.createdById, profile.id));
      const ownedIds = owned.map((p) => p.id);
      const allIds = Array.from(new Set([...memberIds, ...ownedIds]));
      if (allIds.length === 0) return [];
      projectRows = await db.select().from(projects).where(inArray(projects.id, allIds));
    }

    const allProfiles = await db.select().from(profiles);
    const profileMap = new Map(allProfiles.map((p) => [p.id, serializeProfile(p)]));
    const allMembers = await db.select().from(projectMembers);
    const allTasks = await db.select().from(tasks);
    const todayStr = new Date().toISOString().slice(0, 10);

    return projectRows.map((proj) => {
      const members = allMembers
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
      const pTasks = allTasks.filter((t) => t.projectId === proj.id && !t.deletedAt);
      const doneCount = pTasks.filter((t) => t.status === 'done').length;
      const overdueCount = pTasks.filter(
        (t) => t.dueDate && t.dueDate < todayStr && t.status !== 'done',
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
        budgetAmountCents: proj.budgetAmountCents ?? null,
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
    const memberRows = await db.select().from(projectMembers).where(eq(projectMembers.projectId, projectId));
    const allProfiles = await db.select().from(profiles);
    const profileMap = new Map(allProfiles.map((p) => [p.id, serializeProfile(p)]));
    const todayStr = new Date().toISOString().slice(0, 10);
    const pTasks = await db.select().from(tasks).where(eq(tasks.projectId, projectId));
    const activeTasks = pTasks.filter((t) => !t.deletedAt);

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
      budgetAmountCents: proj.budgetAmountCents ?? null,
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
        total: activeTasks.length,
        done: activeTasks.filter((t) => t.status === 'done').length,
        overdue: activeTasks.filter(
          (t) => t.dueDate && t.dueDate < todayStr && t.status !== 'done',
        ).length,
      },
    };
  } catch (error) {
    throw dbError('Failed to fetch project', error);
  }
}

export async function createProjectRecord(
  createdById: number,
  input: {
    title: string;
    description?: string | null;
    department: string;
    status?: ProjectStatus;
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
        status: input.status ?? 'active',
        startDate: input.startDate || null,
        endDate: input.endDate || null,
        createdById,
      })
      .returning();
    const proj = inserted[0];
    const memberIds = Array.from(new Set([createdById, ...(input.memberIds ?? [])]));
    if (memberIds.length > 0) {
      await db.insert(projectMembers).values(
        memberIds.map((userId) => ({
          projectId: proj.id,
          userId,
          projectRole: userId === createdById ? 'lead' : 'contributor',
          assignedById: createdById,
        })),
      );
    }
    const full = await getProjectById(proj.id);
    return full!;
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
          ? existing.archivedAt ?? new Date()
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

    return getProjectById(projectId);
  } catch (error) {
    throw dbError('Failed to update project', error);
  }
}

export async function setProjectMembersRecord(
  projectId: number,
  assignedById: number,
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
          assignedById,
        })),
      );
    }
    return getProjectById(projectId);
  } catch (error) {
    throw dbError('Failed to set project members', error);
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
