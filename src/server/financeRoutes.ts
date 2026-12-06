/**
 * Finance module routes — budgets & project expenses.
 * Access: admin | manager | department === Finance
 * Approve/reject/paid: admin | manager only
 * Budgets: admin | manager | Finance dept
 */
import type { Express } from 'express';
import {
  canUserAccessProject,
  createFinanceExpenseRecord,
  deleteFinanceExpenseRecord,
  getFinanceExpenseById,
  getFinanceSummary,
  listFinanceExpenses,
  updateFinanceExpenseRecord,
  updateProjectBudgetRecord,
  getProjectById,
} from '../db/repository.ts';
import { createNotification } from '../db/notifications.ts';
import {
  createFinanceExpenseSchema,
  updateFinanceExpenseSchema,
  updateProjectBudgetSchema,
} from '../lib/validations.ts';
import {
  type AuthRequest,
  requireAuth,
  requireFinanceAccess,
  canApproveFinance,
  canEditBudgets,
} from '../middleware/auth.ts';

export type FinanceRouteDeps = {
  parseId: (raw: string | undefined) => number | null;
};

export function registerFinanceRoutes(app: Express, deps: FinanceRouteDeps): void {
  const { parseId } = deps;

  app.get('/api/finance/summary', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    try {
      const summary = await getFinanceSummary(req.profile!);
      res.json(summary);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load finance summary';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/finance/expenses', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    try {
      const projectId = req.query.projectId ? parseId(String(req.query.projectId)) : null;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const expenses = await listFinanceExpenses(req.profile!, {
        projectId: projectId ?? undefined,
        status,
      });
      res.json({ expenses });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to list expenses';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/finance/expenses', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const parsed = createFinanceExpenseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid expense' });
      return;
    }
    try {
      const allowed = await canUserAccessProject(req.profile!, parsed.data.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const expense = await createFinanceExpenseRecord(req.profile!.id, parsed.data);
      res.status(201).json({ expense });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to create expense';
      res.status(500).json({ error: message });
    }
  });

  app.patch('/api/finance/expenses/:id', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid expense ID' });
      return;
    }
    const parsed = updateFinanceExpenseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid expense update' });
      return;
    }
    try {
      const existing = await getFinanceExpenseById(id);
      if (!existing || !existing.projectId) {
        res.status(404).json({ error: 'Expense not found' });
        return;
      }
      const allowed = await canUserAccessProject(req.profile!, existing.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const statusChange = parsed.data.status !== undefined && parsed.data.status !== existing.status;
      if (statusChange && ['approved', 'rejected', 'paid'].includes(parsed.data.status!)) {
        if (!canApproveFinance(req.profile)) {
          res.status(403).json({ error: 'Only managers or admins can approve, reject, or mark paid.' });
          return;
        }
      }

      const payload = { ...parsed.data } as typeof parsed.data & { approvedById?: number | null };
      if (statusChange && (parsed.data.status === 'approved' || parsed.data.status === 'paid')) {
        payload.approvedById = req.profile!.id;
      }
      if (statusChange && (parsed.data.status === 'pending' || parsed.data.status === 'draft' || parsed.data.status === 'rejected')) {
        payload.approvedById = null;
      }

      const expense = await updateFinanceExpenseRecord(id, payload);
      if (!expense) {
        res.status(404).json({ error: 'Expense not found' });
        return;
      }

      if (
        statusChange &&
        expense.createdById &&
        expense.createdById !== req.profile!.id &&
        ['approved', 'rejected', 'paid'].includes(expense.status)
      ) {
        const label =
          expense.status === 'approved'
            ? 'approved'
            : expense.status === 'rejected'
              ? 'rejected'
              : 'marked as paid';
        const amount = (expense.amountCents / 100).toFixed(2);
        void createNotification({
          userId: expense.createdById,
          type: 'finance_status',
          title: `Expense ${label}`,
          body: `"${expense.title}" (${expense.currency} ${amount}) was ${label} by ${req.profile!.fullName || req.profile!.email}.`,
          projectId: expense.projectId,
        });
      }

      res.json({ expense });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update expense';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/finance/expenses/:id', requireAuth, requireFinanceAccess, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid expense ID' });
      return;
    }
    try {
      const existing = await getFinanceExpenseById(id);
      if (!existing || !existing.projectId) {
        res.status(404).json({ error: 'Expense not found' });
        return;
      }
      const allowed = await canUserAccessProject(req.profile!, existing.projectId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const isApprover = canApproveFinance(req.profile);
      const isOwner = existing.createdById === req.profile!.id;
      if (!isApprover && !isOwner) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      if (!isApprover && existing.status !== 'draft' && existing.status !== 'pending') {
        res.status(403).json({ error: 'Only draft or pending expenses can be deleted by the creator.' });
        return;
      }
      await deleteFinanceExpenseRecord(id);
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete expense';
      res.status(500).json({ error: message });
    }
  });

  app.patch(
    '/api/projects/:projectId/budget',
    requireAuth,
    requireFinanceAccess,
    async (req: AuthRequest, res) => {
      if (!canEditBudgets(req.profile)) {
        res.status(403).json({ error: 'Forbidden: Budget edits require Finance access.' });
        return;
      }
      const projectId = parseId(req.params.projectId);
      if (!projectId) {
        res.status(400).json({ error: 'Invalid project ID' });
        return;
      }
      const parsed = updateProjectBudgetSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid budget' });
        return;
      }
      try {
        const allowed = await canUserAccessProject(req.profile!, projectId);
        if (!allowed) {
          res.status(403).json({ error: 'Forbidden' });
          return;
        }
        const project = await getProjectById(projectId);
        if (!project) {
          res.status(404).json({ error: 'Project not found' });
          return;
        }
        await updateProjectBudgetRecord(projectId, parsed.data.budgetAmountCents);
        const updated = await getProjectById(projectId);
        res.json({ project: updated });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to update budget';
        res.status(500).json({ error: message });
      }
    },
  );
}
