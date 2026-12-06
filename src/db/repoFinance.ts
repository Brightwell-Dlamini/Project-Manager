import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { financeExpenses, profiles, projects } from './schema.ts';
import type { FinanceExpense, FinanceSummary, Profile } from '../types/domain.ts';
import { dbError, toIso } from './helpers.ts';
import { listProjectsForUser } from './repoProjects.ts';

function serializeExpense(
  row: typeof financeExpenses.$inferSelect,
  extras?: { projectTitle?: string | null; creatorName?: string | null; creatorEmail?: string | null },
): FinanceExpense {
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    description: row.description,
    amountCents: row.amountCents,
    currency: row.currency,
    category: row.category,
    status: row.status,
    incurredOn: row.incurredOn,
    createdById: row.createdById,
    approvedById: row.approvedById,
    approvedAt: toIso(row.approvedAt),
    deletedAt: toIso(row.deletedAt),
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
    updatedAt: toIso(row.updatedAt) ?? new Date().toISOString(),
    projectTitle: extras?.projectTitle ?? null,
    creatorName: extras?.creatorName ?? null,
    creatorEmail: extras?.creatorEmail ?? null,
  };
}

export async function listFinanceExpenses(
  profile: Profile,
  opts?: { projectId?: number; status?: string; limit?: number },
): Promise<FinanceExpense[]> {
  try {
    const accessible = await listProjectsForUser(profile);
    const projectIds = accessible.map((p) => p.id);
    if (projectIds.length === 0 && profile.role !== 'admin') return [];

    const conditions = [isNull(financeExpenses.deletedAt)];
    if (opts?.projectId) {
      conditions.push(eq(financeExpenses.projectId, opts.projectId));
    } else if (profile.role !== 'admin') {
      conditions.push(inArray(financeExpenses.projectId, projectIds.length ? projectIds : [-1]));
    }
    if (opts?.status) {
      conditions.push(eq(financeExpenses.status, opts.status as 'draft' | 'pending' | 'approved' | 'rejected' | 'paid'));
    }

    const limit = Math.min(Math.max(opts?.limit ?? 200, 1), 500);
    const rows = await db
      .select({
        expense: financeExpenses,
        projectTitle: projects.title,
        creatorName: profiles.fullName,
        creatorEmail: profiles.email,
      })
      .from(financeExpenses)
      .leftJoin(projects, eq(financeExpenses.projectId, projects.id))
      .leftJoin(profiles, eq(financeExpenses.createdById, profiles.id))
      .where(and(...conditions))
      .orderBy(desc(financeExpenses.incurredOn), desc(financeExpenses.id))
      .limit(limit);

    return rows.map((r) =>
      serializeExpense(r.expense, {
        projectTitle: r.projectTitle,
        creatorName: r.creatorName,
        creatorEmail: r.creatorEmail,
      }),
    );
  } catch (error) {
    throw dbError('Failed to list finance expenses', error);
  }
}

export async function getFinanceExpenseById(id: number): Promise<FinanceExpense | null> {
  try {
    const rows = await db
      .select({
        expense: financeExpenses,
        projectTitle: projects.title,
        creatorName: profiles.fullName,
        creatorEmail: profiles.email,
      })
      .from(financeExpenses)
      .leftJoin(projects, eq(financeExpenses.projectId, projects.id))
      .leftJoin(profiles, eq(financeExpenses.createdById, profiles.id))
      .where(and(eq(financeExpenses.id, id), isNull(financeExpenses.deletedAt)))
      .limit(1);
    if (!rows[0]) return null;
    return serializeExpense(rows[0].expense, {
      projectTitle: rows[0].projectTitle,
      creatorName: rows[0].creatorName,
      creatorEmail: rows[0].creatorEmail,
    });
  } catch (error) {
    throw dbError('Failed to load expense', error);
  }
}

export async function createFinanceExpenseRecord(
  createdById: number,
  input: {
    projectId: number;
    title: string;
    description?: string | null;
    amountCents: number;
    currency?: string;
    category: string;
    status?: 'draft' | 'pending' | 'approved' | 'rejected' | 'paid';
    incurredOn: string;
  },
): Promise<FinanceExpense> {
  try {
    const inserted = await db
      .insert(financeExpenses)
      .values({
        projectId: input.projectId,
        title: input.title,
        description: input.description ?? null,
        amountCents: input.amountCents,
        currency: input.currency ?? 'SZL',
        category: input.category,
        status: input.status ?? 'pending',
        incurredOn: input.incurredOn,
        createdById,
      })
      .returning();
    return serializeExpense(inserted[0]);
  } catch (error) {
    throw dbError('Failed to create expense', error);
  }
}

export async function updateFinanceExpenseRecord(
  id: number,
  input: {
    title?: string;
    description?: string | null;
    amountCents?: number;
    currency?: string;
    category?: string;
    status?: 'draft' | 'pending' | 'approved' | 'rejected' | 'paid';
    incurredOn?: string;
    approvedById?: number | null;
  },
): Promise<FinanceExpense | null> {
  try {
    const existing = await getFinanceExpenseById(id);
    if (!existing) return null;

    const approvedAt =
      input.status === 'approved' || input.status === 'paid'
        ? existing.approvedAt
          ? new Date(existing.approvedAt)
          : new Date()
        : input.status === 'pending' || input.status === 'draft' || input.status === 'rejected'
          ? null
          : existing.approvedAt
            ? new Date(existing.approvedAt)
            : null;

    await db
      .update(financeExpenses)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.amountCents !== undefined ? { amountCents: input.amountCents } : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.incurredOn !== undefined ? { incurredOn: input.incurredOn } : {}),
        ...(input.approvedById !== undefined ? { approvedById: input.approvedById } : {}),
        approvedAt,
        updatedAt: new Date(),
      })
      .where(eq(financeExpenses.id, id));

    return getFinanceExpenseById(id);
  } catch (error) {
    throw dbError('Failed to update expense', error);
  }
}

export async function deleteFinanceExpenseRecord(id: number): Promise<boolean> {
  try {
    const deleted = await db
      .update(financeExpenses)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(financeExpenses.id, id), isNull(financeExpenses.deletedAt)))
      .returning({ id: financeExpenses.id });
    return deleted.length > 0;
  } catch (error) {
    throw dbError('Failed to delete expense', error);
  }
}

export async function getFinanceSummary(profile: Profile): Promise<FinanceSummary> {
  try {
    const expenses = await listFinanceExpenses(profile, { limit: 500 });
    const accessible = await listProjectsForUser(profile);

    let totalBudgetCents = 0;
    for (const p of accessible) {
      if (!p.isArchived) totalBudgetCents += p.budgetAmountCents ?? 0;
    }

    const spendByStatus: Record<string, number> = {
      draft: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
      paid: 0,
    };
    const byProject = new Map<
      number,
      { projectId: number; title: string; budgetCents: number; spentCents: number; pendingCents: number }
    >();

    for (const p of accessible.filter((x) => !x.isArchived)) {
      byProject.set(p.id, {
        projectId: p.id,
        title: p.title,
        budgetCents: p.budgetAmountCents ?? 0,
        spentCents: 0,
        pendingCents: 0,
      });
    }

    for (const e of expenses) {
      spendByStatus[e.status] = (spendByStatus[e.status] ?? 0) + e.amountCents;
      if (!e.projectId) continue;
      const row = byProject.get(e.projectId);
      if (!row) continue;
      if (e.status === 'approved' || e.status === 'paid') row.spentCents += e.amountCents;
      if (e.status === 'pending') row.pendingCents += e.amountCents;
    }

    const committed =
      (spendByStatus.approved ?? 0) + (spendByStatus.paid ?? 0) + (spendByStatus.pending ?? 0);

    return {
      currency: 'SZL',
      totalBudgetCents,
      totalPendingCents: spendByStatus.pending ?? 0,
      totalApprovedCents: spendByStatus.approved ?? 0,
      totalPaidCents: spendByStatus.paid ?? 0,
      totalCommittedCents: committed,
      remainingBudgetCents: totalBudgetCents - ((spendByStatus.approved ?? 0) + (spendByStatus.paid ?? 0)),
      byProject: Array.from(byProject.values()).sort((a, b) => b.spentCents - a.spentCents),
      recentExpenses: expenses.slice(0, 12),
    };
  } catch (error) {
    throw dbError('Failed to load finance summary', error);
  }
}

export async function updateProjectBudgetRecord(
  projectId: number,
  budgetAmountCents: number | null,
): Promise<void> {
  try {
    await db
      .update(projects)
      .set({ budgetAmountCents, updatedAt: new Date() })
      .where(eq(projects.id, projectId));
  } catch (error) {
    throw dbError('Failed to update project budget', error);
  }
}
