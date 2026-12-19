/**
 * Delivery-layer repository: status updates, risks, decisions, documents,
 * watchers, project finance strip, delivery summary, CSV-friendly task export.
 */
import { and, desc, eq, sql } from 'drizzle-orm';
import { db, describeDatabaseError } from './index.ts';
import {
  aiPlanBaselines,
  financeDocuments,
  financeExpenses,
  profiles,
  projectDecisions,
  projectDocuments,
  projectRisks,
  projects,
  projectUpdates,
  taskWatchers,
} from './schema.ts';
import { serializeProfile, toIso } from './helpers.ts';
import type {
  Profile,
  ProjectDecision,
  ProjectDocument,
  ProjectFinanceStrip,
  ProjectDeliverySummary,
  ProjectRisk,
  ProjectUpdate,
  TaskItem,
  TaskWatcher,
} from '../types/domain.ts';
import { listTasksForProject } from './repoTasks.ts';

function dbError(label: string, error: unknown): Error {
  return new Error(`${label}: ${describeDatabaseError(error)}`);
}

function mapUpdate(row: typeof projectUpdates.$inferSelect, author?: Profile | null): ProjectUpdate {
  return {
    id: row.id,
    projectId: row.projectId,
    authorId: row.authorId,
    title: row.title,
    body: row.body,
    isPublished: row.isPublished,
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
    updatedAt: toIso(row.updatedAt) ?? new Date().toISOString(),
    author: author ?? null,
  };
}

function mapRisk(row: typeof projectRisks.$inferSelect, owner?: Profile | null): ProjectRisk {
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    description: row.description,
    severity: row.severity as ProjectRisk['severity'],
    status: row.status as ProjectRisk['status'],
    ownerId: row.ownerId,
    createdById: row.createdById,
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
    updatedAt: toIso(row.updatedAt) ?? new Date().toISOString(),
    owner: owner ?? null,
  };
}

export async function listProjectUpdates(
  projectId: number,
  opts?: { publishedOnly?: boolean },
): Promise<ProjectUpdate[]> {
  try {
    const rows = await db
      .select()
      .from(projectUpdates)
      .where(
        opts?.publishedOnly
          ? and(eq(projectUpdates.projectId, projectId), eq(projectUpdates.isPublished, true))
          : eq(projectUpdates.projectId, projectId),
      )
      .orderBy(desc(projectUpdates.createdAt));
    const profileRows = await db.select().from(profiles);
    const map = new Map(profileRows.map((p) => [p.id, serializeProfile(p)]));
    return rows.map((r) => mapUpdate(r, map.get(r.authorId) ?? null));
  } catch (error) {
    throw dbError('Failed to list project updates', error);
  }
}

export async function createProjectUpdateRecord(
  projectId: number,
  authorId: number,
  input: { title: string; body: string; isPublished?: boolean },
): Promise<ProjectUpdate> {
  const [row] = await db
    .insert(projectUpdates)
    .values({
      projectId,
      authorId,
      title: input.title,
      body: input.body ?? '',
      isPublished: input.isPublished ?? false,
    })
    .returning();
  return mapUpdate(row);
}

export async function updateProjectUpdateRecord(
  id: number,
  input: { title?: string; body?: string; isPublished?: boolean },
): Promise<ProjectUpdate | null> {
  const [row] = await db
    .update(projectUpdates)
    .set({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.body !== undefined ? { body: input.body } : {}),
      ...(input.isPublished !== undefined ? { isPublished: input.isPublished } : {}),
      updatedAt: new Date(),
    })
    .where(eq(projectUpdates.id, id))
    .returning();
  return row ? mapUpdate(row) : null;
}

export async function deleteProjectUpdateRecord(id: number): Promise<boolean> {
  const deleted = await db.delete(projectUpdates).where(eq(projectUpdates.id, id)).returning();
  return deleted.length > 0;
}

export async function listProjectRisks(projectId: number): Promise<ProjectRisk[]> {
  const rows = await db
    .select()
    .from(projectRisks)
    .where(eq(projectRisks.projectId, projectId))
    .orderBy(desc(projectRisks.updatedAt));
  const profileRows = await db.select().from(profiles);
  const map = new Map(profileRows.map((p) => [p.id, serializeProfile(p)]));
  return rows.map((r) => mapRisk(r, r.ownerId ? map.get(r.ownerId) ?? null : null));
}

export async function createProjectRiskRecord(
  projectId: number,
  createdById: number,
  input: {
    title: string;
    description?: string | null;
    severity?: ProjectRisk['severity'];
    status?: ProjectRisk['status'];
    ownerId?: number | null;
  },
): Promise<ProjectRisk> {
  const [row] = await db
    .insert(projectRisks)
    .values({
      projectId,
      createdById,
      title: input.title,
      description: input.description ?? null,
      severity: input.severity ?? 'medium',
      status: input.status ?? 'open',
      ownerId: input.ownerId ?? null,
    })
    .returning();
  return mapRisk(row);
}

export async function updateProjectRiskRecord(
  id: number,
  input: Partial<{
    title: string;
    description: string | null;
    severity: ProjectRisk['severity'];
    status: ProjectRisk['status'];
    ownerId: number | null;
  }>,
): Promise<ProjectRisk | null> {
  const [row] = await db
    .update(projectRisks)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(projectRisks.id, id))
    .returning();
  return row ? mapRisk(row) : null;
}

export async function deleteProjectRiskRecord(id: number): Promise<boolean> {
  const deleted = await db.delete(projectRisks).where(eq(projectRisks.id, id)).returning();
  return deleted.length > 0;
}

export async function listProjectDecisions(projectId: number): Promise<ProjectDecision[]> {
  const rows = await db
    .select()
    .from(projectDecisions)
    .where(eq(projectDecisions.projectId, projectId))
    .orderBy(desc(projectDecisions.decidedOn), desc(projectDecisions.createdAt));
  const profileRows = await db.select().from(profiles);
  const map = new Map(profileRows.map((p) => [p.id, serializeProfile(p)]));
  return rows.map((r) => ({
    id: r.id,
    projectId: r.projectId,
    title: r.title,
    body: r.body,
    decidedOn: r.decidedOn,
    decidedById: r.decidedById,
    createdAt: toIso(r.createdAt) ?? new Date().toISOString(),
    decidedBy: map.get(r.decidedById) ?? null,
  }));
}

export async function createProjectDecisionRecord(
  projectId: number,
  decidedById: number,
  input: { title: string; body: string; decidedOn: string },
): Promise<ProjectDecision> {
  const [row] = await db
    .insert(projectDecisions)
    .values({
      projectId,
      decidedById,
      title: input.title,
      body: input.body ?? '',
      decidedOn: input.decidedOn,
    })
    .returning();
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    body: row.body,
    decidedOn: row.decidedOn,
    decidedById: row.decidedById,
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
  };
}

export async function deleteProjectDecisionRecord(id: number): Promise<boolean> {
  const deleted = await db.delete(projectDecisions).where(eq(projectDecisions.id, id)).returning();
  return deleted.length > 0;
}

export async function listProjectDocuments(
  projectId: number,
  opts?: { clientShareOnly?: boolean },
): Promise<ProjectDocument[]> {
  const rows = await db
    .select()
    .from(projectDocuments)
    .where(
      opts?.clientShareOnly
        ? and(eq(projectDocuments.projectId, projectId), eq(projectDocuments.clientShare, true))
        : eq(projectDocuments.projectId, projectId),
    )
    .orderBy(desc(projectDocuments.createdAt));
  const profileRows = await db.select().from(profiles);
  const map = new Map(profileRows.map((p) => [p.id, serializeProfile(p)]));
  return rows.map((r) => ({
    id: r.id,
    projectId: r.projectId,
    title: r.title,
    description: r.description,
    fileName: r.fileName,
    storageName: r.storageName,
    fileSize: r.fileSize,
    mimeType: r.mimeType,
    clientShare: r.clientShare,
    uploadedById: r.uploadedById,
    createdAt: toIso(r.createdAt) ?? new Date().toISOString(),
    uploader: map.get(r.uploadedById) ?? null,
  }));
}

export async function createProjectDocumentRecord(input: {
  projectId: number;
  title: string;
  description?: string | null;
  fileName: string;
  storageName: string;
  fileSize: number;
  mimeType: string;
  clientShare?: boolean;
  uploadedById: number;
}): Promise<ProjectDocument> {
  const [row] = await db
    .insert(projectDocuments)
    .values({
      projectId: input.projectId,
      title: input.title,
      description: input.description ?? null,
      fileName: input.fileName,
      storageName: input.storageName,
      fileSize: input.fileSize,
      mimeType: input.mimeType,
      clientShare: input.clientShare ?? false,
      uploadedById: input.uploadedById,
    })
    .returning();
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    description: row.description,
    fileName: row.fileName,
    storageName: row.storageName,
    fileSize: row.fileSize,
    mimeType: row.mimeType,
    clientShare: row.clientShare,
    uploadedById: row.uploadedById,
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
  };
}

export async function updateProjectDocumentShare(
  id: number,
  clientShare: boolean,
): Promise<ProjectDocument | null> {
  const [row] = await db
    .update(projectDocuments)
    .set({ clientShare })
    .where(eq(projectDocuments.id, id))
    .returning();
  if (!row) return null;
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    description: row.description,
    fileName: row.fileName,
    storageName: row.storageName,
    fileSize: row.fileSize,
    mimeType: row.mimeType,
    clientShare: row.clientShare,
    uploadedById: row.uploadedById,
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
  };
}

export async function deleteProjectDocumentRecord(id: number): Promise<ProjectDocument | null> {
  const [row] = await db.delete(projectDocuments).where(eq(projectDocuments.id, id)).returning();
  if (!row) return null;
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    description: row.description,
    fileName: row.fileName,
    storageName: row.storageName,
    fileSize: row.fileSize,
    mimeType: row.mimeType,
    clientShare: row.clientShare,
    uploadedById: row.uploadedById,
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
  };
}

export async function listTaskWatchers(taskId: number): Promise<TaskWatcher[]> {
  const rows = await db.select().from(taskWatchers).where(eq(taskWatchers.taskId, taskId));
  const profileRows = await db.select().from(profiles);
  const map = new Map(profileRows.map((p) => [p.id, serializeProfile(p)]));
  return rows.map((r) => ({
    id: r.id,
    taskId: r.taskId,
    userId: r.userId,
    createdAt: toIso(r.createdAt) ?? new Date().toISOString(),
    user: map.get(r.userId) ?? null,
  }));
}

export async function addTaskWatcher(taskId: number, userId: number): Promise<TaskWatcher> {
  const existing = await db
    .select()
    .from(taskWatchers)
    .where(and(eq(taskWatchers.taskId, taskId), eq(taskWatchers.userId, userId)));
  if (existing[0]) {
    const r = existing[0];
    return { id: r.id, taskId: r.taskId, userId: r.userId, createdAt: toIso(r.createdAt) ?? new Date().toISOString() };
  }
  const [row] = await db.insert(taskWatchers).values({ taskId, userId }).returning();
  return { id: row.id, taskId: row.taskId, userId: row.userId, createdAt: toIso(row.createdAt) ?? new Date().toISOString() };
}

export async function removeTaskWatcher(taskId: number, userId: number): Promise<boolean> {
  const deleted = await db
    .delete(taskWatchers)
    .where(and(eq(taskWatchers.taskId, taskId), eq(taskWatchers.userId, userId)))
    .returning();
  return deleted.length > 0;
}

export async function getProjectFinanceStrip(projectId: number): Promise<ProjectFinanceStrip> {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  const expenseRows = await db
    .select({ total: sql<number>`coalesce(sum(${financeExpenses.amountCents}), 0)` })
    .from(financeExpenses)
    .where(eq(financeExpenses.projectId, projectId));
  const docRows = await db.select().from(financeDocuments).where(eq(financeDocuments.projectId, projectId));
  const invoiceDocs = docRows.filter((d) => d.docType === 'invoice');
  const invoicedTotalCents = invoiceDocs.reduce((s, d) => s + (d.totalCents ?? 0), 0);
  const paidTotalCents = invoiceDocs.reduce((s, d) => s + (d.amountPaidCents ?? 0), 0);
  return {
    projectId,
    budgetAmountCents: project?.budgetAmountCents ?? null,
    expenseTotalCents: Number(expenseRows[0]?.total ?? 0),
    invoicedTotalCents,
    paidTotalCents,
    outstandingCents: Math.max(0, invoicedTotalCents - paidTotalCents),
    currency: invoiceDocs[0]?.currency ?? 'SZL',
  };
}

export async function getProjectDeliverySummary(projectId: number): Promise<ProjectDeliverySummary> {
  const taskList = await listTasksForProject(projectId);
  const now = new Date().toISOString().slice(0, 10);
  const totalTasks = taskList.length;
  const doneTasks = taskList.filter((t) => t.status === 'done').length;
  const openTasks = totalTasks - doneTasks;
  const overdueTasks = taskList.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < now).length;
  const blockedTasks = taskList.filter((t) => t.isBlocked || t.blockedByTaskId).length;
  const milestones = taskList.filter((t) => t.isMilestone);
  const milestoneDone = milestones.filter((t) => t.status === 'done').length;
  const risks = await listProjectRisks(projectId);
  const openRisks = risks.filter((r) => r.status !== 'closed');
  return {
    projectId,
    totalTasks,
    doneTasks,
    openTasks,
    overdueTasks,
    blockedTasks,
    milestoneTotal: milestones.length,
    milestoneDone,
    completionRate: totalTasks === 0 ? 0 : Math.round((doneTasks / totalTasks) * 100),
    openRisks: openRisks.length,
    criticalRisks: openRisks.filter((r) => r.severity === 'critical').length,
  };
}

export async function saveAiPlanBaseline(
  projectId: number,
  createdById: number,
  goal: string | null,
  planJson: Record<string, unknown>,
  accepted: boolean,
): Promise<void> {
  await db.insert(aiPlanBaselines).values({ projectId, createdById, goal, planJson, accepted });
}

export async function listAiPlanBaselines(projectId: number) {
  const rows = await db
    .select()
    .from(aiPlanBaselines)
    .where(eq(aiPlanBaselines.projectId, projectId))
    .orderBy(desc(aiPlanBaselines.createdAt));
  return rows.map((r) => ({
    id: r.id,
    projectId: r.projectId,
    createdById: r.createdById,
    goal: r.goal,
    planJson: r.planJson,
    accepted: r.accepted,
    createdAt: toIso(r.createdAt) ?? new Date().toISOString(),
  }));
}

export function tasksToCsv(taskList: TaskItem[]): string {
  const header = [
    'id', 'projectId', 'title', 'status', 'priority', 'assignee', 'startDate', 'dueDate',
    'isMilestone', 'isBlocked', 'clientVisible', 'tags',
  ];
  const escape = (v: unknown) => {
    const s = v == null ? '' : String(v);
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [header.join(',')];
  for (const t of taskList) {
    lines.push(
      [
        t.id, t.projectId, t.title, t.status, t.priority,
        t.assignee?.fullName || t.assignee?.email || '',
        t.startDate ?? '', t.dueDate ?? '', t.isMilestone, t.isBlocked, t.clientVisible,
        (t.tags ?? []).join('|'),
      ].map(escape).join(','),
    );
  }
  return lines.join('\n');
}
