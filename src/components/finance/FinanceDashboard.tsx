import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  FileText,
  Loader2,
  Receipt,
  TrendingUp,
  Wallet,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { cn, formatShortDate } from '../../lib/utils';
import type { FinanceExpense, FinanceSummary, Profile, Project } from '../../types/domain';
import { Button } from '../ui/Primitives';

interface FinanceDocument {
  id: number;
  docType: 'quote' | 'order' | 'invoice';
  docNumber: string;
  clientName?: string | null;
  status: string;
  totalCents: number;
  amountPaidCents?: number;
  currency: string;
  issueDate: string;
  dueDate?: string | null;
  projectId?: number | null;
}

interface AgingSummary {
  currentCents: number;
  days1to30Cents: number;
  days31to60Cents: number;
  days61to90Cents: number;
  days90PlusCents: number;
  totalOutstandingCents: number;
}

function money(cents: number, currency = 'SZL') {
  return `${currency} ${(cents / 100).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function FinanceDashboard({
  currentUser,
  projects,
  onOpenTab,
}: {
  currentUser: Profile;
  projects: Project[];
  onOpenTab: (tab: string) => void;
}) {
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [documents, setDocuments] = useState<FinanceDocument[]>([]);
  const [expenses, setExpenses] = useState<FinanceExpense[]>([]);
  const [aging, setAging] = useState<AgingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sum, docs, exp, age] = await Promise.all([
        apiFetch<FinanceSummary>('/api/finance/summary'),
        apiFetch<{ documents: FinanceDocument[] }>('/api/finance/documents'),
        apiFetch<{ expenses: FinanceExpense[] }>('/api/finance/expenses'),
        apiFetch<AgingSummary>('/api/finance/aging'),
      ]);
      setSummary(sum);
      setDocuments(docs.documents ?? []);
      setExpenses(exp.expenses ?? []);
      setAging(age);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load finance dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const pipeline = useMemo(() => {
    const quotes = documents.filter((d) => d.docType === 'quote');
    const orders = documents.filter((d) => d.docType === 'order');
    const invoices = documents.filter((d) => d.docType === 'invoice');
    const openInvoices = invoices.filter((d) => !['paid', 'void'].includes(d.status));
    return {
      quotes: quotes.length,
      orders: orders.length,
      invoices: invoices.length,
      openInvoices: openInvoices.length,
      invoicedCents: invoices.reduce((s, d) => s + (d.totalCents || 0), 0),
      paidCents: invoices.reduce((s, d) => s + (d.amountPaidCents || 0), 0),
    };
  }, [documents]);

  const projectStrip = useMemo(() => {
    const active = projects.filter((p) => !p.isArchived);
    return active.map((p) => {
      const exp = expenses.filter((e) => e.projectId === p.id && e.status !== 'rejected');
      const expenseTotal = exp.reduce((s, e) => s + e.amountCents, 0);
      const inv = documents.filter((d) => d.projectId === p.id && d.docType === 'invoice');
      const invoiced = inv.reduce((s, d) => s + (d.totalCents || 0), 0);
      const paid = inv.reduce((s, d) => s + (d.amountPaidCents || 0), 0);
      return {
        id: p.id,
        title: p.title,
        budget: p.budgetAmountCents ?? null,
        expenseTotal,
        invoiced,
        paid,
        outstanding: Math.max(0, invoiced - paid),
      };
    });
  }, [projects, expenses, documents]);

  const recentDocs = useMemo(
    () =>
      [...documents]
        .sort((a, b) => (b.issueDate || '').localeCompare(a.issueDate || ''))
        .slice(0, 6),
    [documents],
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin" /> Loading finance desk…
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 text-red-800 p-4 text-sm">
        {error}
        <Button size="sm" className="mt-3" onClick={() => void load()}>
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi
          label="Pending expenses"
          value={money((summary as { pendingExpensesCents?: number })?.pendingExpensesCents ?? 0)}
          hint="Awaiting approval"
          onClick={() => onOpenTab('expenses')}
        />
        <Kpi
          label="Approved expenses"
          value={money((summary as { approvedExpensesCents?: number })?.approvedExpensesCents ?? 0)}
          hint="Ready to pay"
          onClick={() => onOpenTab('expenses')}
        />
        <Kpi
          label="Invoiced"
          value={money(pipeline.invoicedCents)}
          hint={`${pipeline.invoices} invoices`}
          onClick={() => onOpenTab('invoices')}
        />
        <Kpi
          label="Outstanding"
          value={money(aging?.totalOutstandingCents ?? pipeline.invoicedCents - pipeline.paidCents)}
          hint="Collections"
          onClick={() => onOpenTab('aging')}
          warn={(aging?.totalOutstandingCents ?? 0) > 0}
        />
      </div>

      <section className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-emerald-700" />
            Commercial pipeline
          </h3>
          <p className="text-[11px] text-slate-500">Quote → Order → Invoice</p>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <PipelineCard label="Quotes" count={pipeline.quotes} onClick={() => onOpenTab('quotes')} />
          <PipelineCard label="Orders" count={pipeline.orders} onClick={() => onOpenTab('orders')} />
          <PipelineCard
            label="Invoices"
            count={pipeline.invoices}
            sub={`${pipeline.openInvoices} open`}
            onClick={() => onOpenTab('invoices')}
          />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => onOpenTab('quotes')}>
            <FileText className="h-3.5 w-3.5" /> New quote
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onOpenTab('expenses')}>
            <Wallet className="h-3.5 w-3.5" /> Submit expense
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onOpenTab('payments')}>
            <Receipt className="h-3.5 w-3.5" /> Record payment
          </Button>
        </div>
      </section>

      {aging && (
        <section className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5">
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Receivables aging
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-sm">
            <AgeCell label="Current" cents={aging.currentCents} />
            <AgeCell label="1–30 days" cents={aging.days1to30Cents} />
            <AgeCell label="31–60" cents={aging.days31to60Cents} />
            <AgeCell label="61–90" cents={aging.days61to90Cents} />
            <AgeCell label="90+" cents={aging.days90PlusCents} warn />
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5">
        <h3 className="text-sm font-semibold mb-3">Project commercial strip</h3>
        <p className="text-xs text-slate-500 mb-3">
          Budget vs expenses vs billed for accessible projects.
        </p>
        {projectStrip.length === 0 ? (
          <p className="text-sm text-slate-500">No active projects.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-stone-100 dark:border-slate-800">
                  <th className="py-2 pr-3 font-medium">Project</th>
                  <th className="py-2 pr-3 font-medium">Budget</th>
                  <th className="py-2 pr-3 font-medium">Expenses</th>
                  <th className="py-2 pr-3 font-medium">Invoiced</th>
                  <th className="py-2 pr-3 font-medium">Paid</th>
                  <th className="py-2 font-medium">Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {projectStrip.map((row) => (
                  <tr key={row.id} className="border-b border-stone-50 dark:border-slate-800/80 last:border-0">
                    <td className="py-2.5 pr-3 font-medium">{row.title}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{row.budget == null ? '—' : money(row.budget)}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{money(row.expenseTotal)}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{money(row.invoiced)}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{money(row.paid)}</td>
                    <td className="py-2.5 tabular-nums font-medium">{money(row.outstanding)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold">Recent documents</h3>
          <button
            type="button"
            className="text-xs text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1"
            onClick={() => onOpenTab('invoices')}
          >
            View all <ArrowRight className="h-3 w-3" />
          </button>
        </div>
        <ul className="space-y-2">
          {recentDocs.map((d) => (
            <li
              key={d.id}
              className="flex flex-wrap items-center justify-between gap-2 text-sm rounded-xl border border-stone-100 dark:border-slate-800 px-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="font-medium truncate">
                  {d.docNumber}{' '}
                  <span className="text-xs font-normal text-slate-500 capitalize">({d.docType})</span>
                </p>
                <p className="text-[11px] text-slate-500">
                  {d.clientName || 'Client'} · {formatShortDate(d.issueDate)} · {d.status}
                </p>
              </div>
              <span className="tabular-nums font-semibold">{money(d.totalCents, d.currency)}</span>
            </li>
          ))}
          {recentDocs.length === 0 && (
            <p className="text-sm text-slate-500">No documents yet. Start with a quote.</p>
          )}
        </ul>
      </section>
    </div>
  );
}

function Kpi({
  label,
  value,
  hint,
  onClick,
  warn,
}: {
  label: string;
  value: string;
  hint?: string;
  onClick?: () => void;
  warn?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'text-left rounded-2xl border p-4 transition hover:shadow-sm',
        warn
          ? 'border-amber-200 bg-amber-50/60 dark:bg-amber-950/20 dark:border-amber-900/40'
          : 'border-stone-200 dark:border-slate-800 bg-white dark:bg-[#11161F]',
      )}
    >
      <p className="text-[10px] uppercase tracking-wider text-slate-500">{label}</p>
      <p className="text-lg font-semibold mt-1 tabular-nums">{value}</p>
      {hint && <p className="text-[11px] text-slate-500 mt-0.5">{hint}</p>}
    </button>
  );
}

function PipelineCard({
  label,
  count,
  sub,
  onClick,
}: {
  label: string;
  count: number;
  sub?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xl border border-stone-200 dark:border-slate-800 bg-stone-50 dark:bg-slate-900/50 p-4 text-left hover:border-emerald-600/40 transition"
    >
      <p className="text-[11px] uppercase tracking-wider text-slate-500">{label}</p>
      <p className="text-2xl font-semibold mt-1">{count}</p>
      {sub && <p className="text-[11px] text-slate-500 mt-0.5">{sub}</p>}
    </button>
  );
}

function AgeCell({ label, cents, warn }: { label: string; cents: number; warn?: boolean }) {
  return (
    <div
      className={cn(
        'rounded-xl p-3 border',
        warn ? 'border-red-200 bg-red-50/50 dark:bg-red-950/20' : 'border-stone-100 dark:border-slate-800',
      )}
    >
      <p className="text-[10px] uppercase text-slate-500">{label}</p>
      <p className="text-sm font-semibold tabular-nums mt-1">{money(cents)}</p>
    </div>
  );
}
