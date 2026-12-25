import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from './index.ts';
import { financeClients, profiles, projectMembers, projects, tasks } from './schema.ts';
import type { Profile, Project, ProjectPrimaryClient, ProjectStatus } from '../types/domain.ts';
import { dbError, toIso, serializeProfile } from './helpers.ts';

function mapPrimaryClient(
  clientId: number | null | undefined,
  clientMap: Map<number, ProjectPrimaryClient>,
): ProjectPrimaryClient | null {
  if (clientId == null) return null;
  return clientMap.get(clientId) ?? null;
}

async function loadClientMap(ids: number[]): Promise<Map<number, ProjectPrimaryClient>> {
  const unique = Array.from(new Set(ids.filter((id): id is number => typeof id === 'number')));
  const map = new Map<number, ProjectPrimaryClient>();
  if (unique.length === 0) return map;
  const rows = await db
    .select({
      id: financeClients.id,
      name: financeClients.name,
      company: financeClients.company,
    })
    .from(financeClients)
    .where(and(inArray(financeClients.id, unique), isNull(financeClients.deletedAt)));
  for (const row of rows) {
    map.set(row.id, { id: row.id, name: row.name, company: row.company });
  }
  return map;
}

function serializeProjectRow(
  proj: typeof projects.$inferSelect,
  members: Project['members'],
  taskStats: Project['taskStats'],
  clientMap: Map<number, ProjectPrimaryClient>,
): Project {
  const primaryClientId = proj.primaryClientId ?? null;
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
    primaryClientId,
    primaryClient: mapPrimaryClient(primaryClientId, clientMap),
    createdAt: toIso(proj.createdAt) ?? new Date().toISOString(),
    updatedAt: toIso(proj.updatedAt) ?? new Date().toISOString(),
    members,
    taskStats,
  };
}

export async function canUserAccessProject(profile: Profile, projectId: number): Promise<boolean> {
  if (profile.role === 'admin') return true;
  try {
    if (profile.role === 'client') {
      if (!profile.clientId) return false;
      const linked = await db
        .select({ id: projects.id })
        .from(projects)
        .where(
          and(eq(projects.id, projectId), eq(projects.primaryClientId, profile.clientId)),
        )
        .limit(1);
      return linked.length > 0;
    }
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
      // Portal access is derived: projects billed to this contact's client org
      if (!profile.clientId) return [];
      projectRows = await db
        .select()
        .from(projects)
        .where(eq(projects.primaryClientId, profile.clientId));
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
    const clientMap = await loadClientMap(projectRows.map((p) => p.primaryClientId ?? 0).filter(Boolean));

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

      return serializeProjectRow(
        proj,
        members,
        { total: pTasks.length, done: doneCount, overdue: overdueCount },
        clientMap,
      );
    });
  } catch (error) {
    throw dbError('Failed to list projects', error);
  }
}

export async function getProjectById(projectId: number): Promise<Project | null> {
  try {
    const rows = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    const proj = rows[0];
    if (!proj) return null;

    const allProfiles = await db.select().from(profiles);
    const profileMap = new Map(allProfiles.map((p) => [p.id, serializeProfile(p)]));
    const memberRows = await db.select().from(projectMembers).where(eq(projectMembers.projectId, projectId));
    const taskRows = await db.select().from(tasks).where(eq(tasks.projectId, projectId));
    const todayStr = new Date().toISOString().slice(0, 10);
    const openTasks = taskRows.filter((t) => !t.deletedAt);
    const doneCount = openTasks.filter((t) => t.status === 'done').length;
    const overdueCount = openTasks.filter(
      (t) => t.dueDate && t.dueDate < todayStr && t.status !== 'done',
    ).length;
    const clientMap = await loadClientMap(proj.primaryClientId != null ? [proj.primaryClientId] : []);

    return serializeProjectRow(
      proj,
      memberRows.map((m) => ({
        id: m.id,
        projectId: m.projectId,
        userId: m.userId,
        projectRole: m.projectRole as 'lead' | 'contributor' | 'viewer' | 'client',
        assignedById: m.assignedById,
        createdAt: toIso(m.createdAt) ?? new Date().toISOString(),
        user: profileMap.get(m.userId),
      })),
      { total: openTasks.length, done: doneCount, overdue: overdueCount },
      clientMap,
    );
  } catch (error) {
    throw dbError('Failed to get project', error);
  }
}

export async function createProjectRecord(
  input: {
    title: string;
    description?: string | null;
    department?: string;
    status?: ProjectStatus;
    startDate?: string | null;
    endDate?: string | null;
    budgetAmountCents?: number | null;
    primaryClientId?: number | null;
    memberIds?: number[];
  },
  createdById: number,
): Promise<Project> {
  try {
    const [proj] = await db
      .insert(projects)
      .values({
        title: input.title,
        description: input.description ?? null,
        department: input.department ?? 'General',
        status: input.status ?? 'active',
        startDate: input.startDate ?? null,
        endDate: input.endDate ?? null,
        budgetAmountCents: input.budgetAmountCents ?? null,
        primaryClientId: input.primaryClientId ?? null,
        createdById,
      })
      .returning();

    await db.insert(projectMembers).values({
      projectId: proj.id,
      userId: createdById,
      projectRole: 'lead',
      assignedById: createdById,
    });

    const extraIds = (input.memberIds ?? []).filter((id) => id !== createdById);
    if (extraIds.length > 0) {
      await db.insert(projectMembers).values(
        extraIds.map((userId) => ({
          projectId: proj.id,
          userId,
          projectRole: 'contributor',
          assignedById: createdById,
        })),
      );
    }

    const full = await getProjectById(proj.id);
    if (!full) throw new Error('Project created but could not be reloaded');
    return full;
  } catch (error) {
    throw dbError('Failed to create project', error);
  }
}

export async function updateProjectRecord(
  projectId: number,
  _actorId: number,
  input: {
    title?: string;
    description?: string | null;
    department?: string;
    status?: ProjectStatus;
    isArchived?: boolean;
    startDate?: string | null;
    endDate?: string | null;
    budgetAmountCents?: number | null;
    primaryClientId?: number | null;
  },
): Promise<Project | null> {
  try {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (input.title !== undefined) patch.title = input.title;
    if (input.description !== undefined) patch.description = input.description;
    if (input.department !== undefined) patch.department = input.department;
    if (input.status !== undefined) patch.status = input.status;
    if (input.startDate !== undefined) patch.startDate = input.startDate;
    if (input.endDate !== undefined) patch.endDate = input.endDate;
    if (input.budgetAmountCents !== undefined) patch.budgetAmountCents = input.budgetAmountCents;
    if (input.primaryClientId !== undefined) patch.primaryClientId = input.primaryClientId;
    if (input.isArchived !== undefined) {
      patch.isArchived = input.isArchived;
      patch.archivedAt = input.isArchived ? new Date() : null;
    }

    const [updated] = await db
      .update(projects)
      .set(patch)
      .where(eq(projects.id, projectId))
      .returning();
    if (!updated) return null;
    return getProjectById(projectId);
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

export async function setProjectMembersRecord(
  projectId: number,
  assignedById: number,
  members: Array<{ userId: number; projectRole?: string }>,
): Promise<Project | null> {
  try {
    const existing = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    if (existing.length === 0) return null;

    await db.delete(projectMembers).where(eq(projectMembers.projectId, projectId));
    if (members.length > 0) {
      await db.insert(projectMembers).values(
        members.map((m) => ({
          projectId,
          userId: m.userId,
          projectRole: m.projectRole || 'contributor',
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
