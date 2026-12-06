import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Banknote,
  Check,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { cn, formatShortDate } from '../../lib/utils';
import type {
  FinanceExpense,
  FinanceSummary,
  Profile,
  Project,
} from '../../types/domain';
import { Button, Input, Select } from '../ui/Primitives';

const CATEGORIES = [
  'Travel',
  'Software',
  'Hardware',
  'Contractors',
  'Marketing',
  'Office',
  'Professional services',
  'Other',
];

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  paid: 'Paid',
};

function formatMoney(cents: number, currency = 'SZL'): string {
  const value = (cents / 100).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${currency} ${value}`;
}

function parseAmountToCents(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function FinanceView({
  currentUser,
  projects,
}: {
  currentUser: Profile;
  projects: Project[];
}) {
  const canManage = currentUser.role === 'admin' || currentUser.role === 'manager';
  const activeProjects = useMemo(
    () => projects.filter((p) => !p.isArchived),
    [projects],
  );

  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [expenses, setExpenses] = useState<FinanceExpense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [projectId, setProjectId] = useState<string>('');
  const [incurredOn, setIncurredOn] = useState(
    () => new Date().toISOString().slice(0, 10),
  );

  const [budgetEdits, setBudgetEdits] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (projectFilter !== 'all') qs.set('projectId', projectFilter);
      const [sum, list] = await Promise.all([
        apiFetch<FinanceSummary>('/api/finance/summary'),
        apiFetch<{ expenses: FinanceExpense[] }>(
          `/api/finance/expenses${qs.toString() ? `?${qs}` : ''}`,
        ),
      ]);
      setSummary(sum);
      setExpenses(list.expenses);
      const edits: Record<number, string> = {};
      for (const row of sum.byProject) {
        edits[row.projectId] = (row.budgetCents / 100).toFixed(2);
      }
      setBudgetEdits(edits);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load finance data');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, projectFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!projectId && activeProjects[0]) {
      setProjectId(String(activeProjects[0].id));
    }
  }, [activeProjects, projectId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cents = parseAmountToCents(amount);
    if (cents == null) {
      setError('Enter a valid amount.');
      return;
    }
    if (!projectId) {
      setError('Select a project.');
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/finance/expenses', {
        method: 'POST',
        body: JSON.stringify({
          projectId: Number(projectId),
          title: title.trim(),
          description: description.trim() || null,
          amountCents: cents,
          currency: 'SZL',
          category,
          status: 'pending',
          incurredOn,
        }),
      });
      setSuccess('Expense submitted for approval.');
      setFormOpen(false);
      setTitle('');
      setDescription('');
      setAmount('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create expense');
    } finally {
      setBusy(false);
    }
  };

  const handleStatus = async (
    id: number,
    status: 'approved' | 'rejected' | 'paid' | 'pending',
  ) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/finance/expenses/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setSuccess(`Expense marked ${STATUS_LABEL[status].toLowerCase()}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update expense');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: number) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/finance/expenses/${id}`, { method: 'DELETE' });
      setSuccess('Expense removed.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete expense');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBudget = async (pid: number) => {
    const cents = parseAmountToCents(budgetEdits[pid] ?? '0');
    if (cents == null) {
      setError('Invalid budget amount.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/projects/${pid}/budget`, {
        method: 'PATCH',
        body: JSON.stringify({ budgetAmountCents: cents }),
      });
      setSuccess('Project budget updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update budget');
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-6 sm:space-y-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-100">
            Finance
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Project budgets and expense approvals (SZL).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            Refresh
          </Button>
          <Button size="sm" onClick={() => setFormOpen((o) => !o)}>
            <Plus className="h-3.5 w-3.5" />
            New expense
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          {success}
        </div>
      )}

      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            { label: 'Total budget', value: summary.totalBudgetCents },
            { label: 'Pending', value: summary.totalPendingCents },
            { label: 'Approved + paid', value: summary.totalApprovedCents + summary.totalPaidCents },
            { label: 'Remaining', value: summary.remainingBudgetCents },
          ].map((card) => (
            <div
              key={card.label}
              className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4"
            >
              <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {card.label}
              </div>
              <div className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatMoney(card.value, summary.currency)}
              </div>
            </div>
          ))}
        </div>
      )}

      {formOpen && (
        <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Submit expense
          </h2>
          <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Title</label>
              <Input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Vendor or purpose" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Project</label>
              <Select required value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                {activeProjects.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Amount (SZL)</label>
              <Input required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" inputMode="decimal" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Category</label>
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Incurred on</label>
              <Input type="date" required value={incurredOn} onChange={(e) => setIncurredOn(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Notes</label>
              <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional details" />
            </div>
            <div className="sm:col-span-2 flex gap-2">
              <Button type="submit" disabled={busy}>
                <Banknote className="h-3.5 w-3.5" />
                Submit
              </Button>
              <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>Cancel</Button>
            </div>
          </form>
        </section>
      )}

      {canManage && summary && summary.byProject.length > 0 && (
        <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
          <div className="px-4 sm:px-5 py-3 border-b border-stone-200/80 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">Project budgets</h2>
          </div>
          <div className="divide-y divide-stone-100 dark:divide-slate-800">
            {summary.byProject.map((row) => (
              <div key={row.projectId} className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{row.title}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Spent {formatMoney(row.spentCents)} · Pending {formatMoney(row.pendingCents)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    className="w-32"
                    value={budgetEdits[row.projectId] ?? '0'}
                    onChange={(e) => setBudgetEdits((prev) => ({ ...prev, [row.projectId]: e.target.value }))}
                    inputMode="decimal"
                  />
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleSaveBudget(row.projectId)}>
                    Save
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-stone-200/80 dark:border-slate-800 flex flex-wrap items-center gap-2 justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">Expenses</h2>
          <div className="flex flex-wrap gap-2">
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="text-xs w-32">
              <option value="all">All statuses</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </Select>
            <Select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className="text-xs w-40">
              <option value="all">All projects</option>
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </Select>
          </div>
        </div>

        {loading && expenses.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading expenses…</div>
        ) : expenses.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No expenses yet.</div>
        ) : (
          <div className="divide-y divide-stone-100 dark:divide-slate-800">
            {expenses.map((exp) => (
              <div key={exp.id} className="px-4 sm:px-5 py-3 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{exp.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {exp.projectTitle ?? 'Project'} · {exp.category} · {formatShortDate(exp.incurredOn)}
                      {exp.creatorName ? ` · ${exp.creatorName}` : ''}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatMoney(exp.amountCents, exp.currency)}
                    </div>
                    <div
                      className={cn(
                        'text-[11px] font-medium capitalize',
                        exp.status === 'approved' || exp.status === 'paid'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : exp.status === 'rejected'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400',
                      )}
                    >
                      {STATUS_LABEL[exp.status] ?? exp.status}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {canManage && exp.status === 'pending' && (
                    <>
                      <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleStatus(exp.id, 'approved')}>
                        <Check className="h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void handleStatus(exp.id, 'rejected')}>
                        <X className="h-3.5 w-3.5" /> Reject
                      </Button>
                    </>
                  )}
                  {canManage && exp.status === 'approved' && (
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleStatus(exp.id, 'paid')}>
                      Mark paid
                    </Button>
                  )}
                  {(canManage ||
                    (exp.createdById === currentUser.id &&
                      (exp.status === 'draft' || exp.status === 'pending'))) && (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void handleDelete(exp.id)}>
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </motion.div>
  );
}
