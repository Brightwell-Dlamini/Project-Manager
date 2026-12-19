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
    } else if (profile.role === 'client') {
      // Clients only see projects they are explicitly linked to
      const memberRows = await db
        .select({ projectId: projectMembers.projectId })
        .from(projectMembers)
        .where(eq(projectMembers.userId, profile.id));
      const memberIds = memberRows.map((r) => r.projectId);
      if (memberIds.length === 0) return [];
      projectRows = await db.select().from(projects).where(inArray(projects.id, memberIds));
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
          projectRole: m.projectRole as 'lead' | 'contributor' | 'viewer' | 'client',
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
        projectRole: m.projectRole as 'lead' | 'contributor' | 'viewer' | 'client',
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
  creatorId: number,
  input: {
    title: string;
    description?: string | null;
    department?: string;
    status?: ProjectStatus;
    startDate?: string | null;
    endDate?: string | null;
    budgetAmountCents?: number | null;
    memberIds?: number[];
  },
): Promise<Project> {
  try {
    const inserted = await db
      .insert(projects)
      .values({
        title: input.title,
        description: input.description ?? null,
        department: input.department ?? 'General',
        status: input.status ?? 'active',
        startDate: input.startDate ?? null,
        endDate: input.endDate ?? null,
        createdById: creatorId,
        budgetAmountCents: input.budgetAmountCents ?? null,
      })
      .returning();

    const projectId = inserted[0].id;
    await db.insert(projectMembers).values({
      projectId,
      userId: creatorId,
      projectRole: 'lead',
      assignedById: creatorId,
    });

    const extraIds = (input.memberIds ?? []).filter((id) => id !== creatorId);
    for (const userId of extraIds) {
      await db.insert(projectMembers).values({
        projectId,
        userId,
        projectRole: 'contributor',
        assignedById: creatorId,
      });
    }

    const full = await getProjectById(projectId);
    if (!full) throw new Error('Project created but could not be reloaded');
    return full;
  } catch (error) {
    throw dbError('Failed to create project', error);
  }
}

export async function updateProjectRecord(
  projectId: number,
  input: {
    title?: string;
    description?: string | null;
    department?: string;
    status?: ProjectStatus;
    isArchived?: boolean;
    startDate?: string | null;
    endDate?: string | null;
    budgetAmountCents?: number | null;
  },
): Promise<Project | null> {
  try {
    const existing = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    if (existing.length === 0) return null;

    await db
      .update(projects)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.department !== undefined ? { department: input.department } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.isArchived !== undefined
          ? {
              isArchived: input.isArchived,
              archivedAt: input.isArchived ? new Date() : null,
            }
          : {}),
        ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
        ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
        ...(input.budgetAmountCents !== undefined
          ? { budgetAmountCents: input.budgetAmountCents }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(projects.id, projectId));

    return await getProjectById(projectId);
  } catch (error) {
    throw dbError('Failed to update project', error);
  }
}

export async function addProjectMemberRecord(
  projectId: number,
  userId: number,
  projectRole: string,
  assignedById: number,
): Promise<void> {
  try {
    await db
      .insert(projectMembers)
      .values({ projectId, userId, projectRole, assignedById })
      .onConflictDoNothing();
  } catch (error) {
    throw dbError('Failed to add project member', error);
  }
}

export async function removeProjectMemberRecord(projectId: number, userId: number): Promise<boolean> {
  try {
    const deleted = await db
      .delete(projectMembers)
      .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
      .returning({ id: projectMembers.id });
    return deleted.length > 0;
  } catch (error) {
    throw dbError('Failed to remove project member', error);
  }
}
