import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { FinanceExpense, Project } from '../../types/domain';

interface FinanceDocument {
  id: number;
  docType: string;
  totalCents: number;
  amountPaidCents?: number;
  projectId?: number | null;
  currency: string;
}

function money(cents: number | null | undefined, currency = 'SZL') {
  if (cents == null) return '—';
  return `${currency} ${(cents / 100).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function ProjectCommercialStrip({ project }: { project: Project }) {
  const [loading, setLoading] = useState(true);
  const [expenseTotal, setExpenseTotal] = useState(0);
  const [invoiced, setInvoiced] = useState(0);
  const [paid, setPaid] = useState(0);
  const [currency, setCurrency] = useState('SZL');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [exp, docs] = await Promise.all([
        apiFetch<{ expenses: FinanceExpense[] }>(`/api/finance/expenses?projectId=${project.id}`),
        apiFetch<{ documents: FinanceDocument[] }>(`/api/finance/documents?projectId=${project.id}`),
      ]);
      const expenses = (exp.expenses ?? []).filter((e) => e.status !== 'rejected');
      setExpenseTotal(expenses.reduce((s, e) => s + e.amountCents, 0));
      const inv = (docs.documents ?? []).filter((d) => d.docType === 'invoice');
      setInvoiced(inv.reduce((s, d) => s + (d.totalCents || 0), 0));
      setPaid(inv.reduce((s, d) => s + (d.amountPaidCents || 0), 0));
      if (inv[0]?.currency) setCurrency(inv[0].currency);
    } catch {
      // finance access may be restricted — strip stays quiet
    } finally {
      setLoading(false);
    }
  }, [project.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const budget = project.budgetAmountCents ?? null;
  const outstanding = Math.max(0, invoiced - paid);

  return (
    <section className="rounded-2xl border border-emerald-200/70 dark:border-emerald-900/40 bg-emerald-50/40 dark:bg-emerald-950/20 p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-200">
          Commercial · budget vs actual vs billed
        </p>
        {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" />}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
        <div>
          <p className="text-xs text-slate-500">Budget</p>
          <p className="font-semibold tabular-nums">{money(budget, currency)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Expenses</p>
          <p className="font-semibold tabular-nums">{money(expenseTotal, currency)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Invoiced</p>
          <p className="font-semibold tabular-nums">{money(invoiced, currency)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Outstanding</p>
          <p className="font-semibold tabular-nums">{money(outstanding, currency)}</p>
        </div>
      </div>
    </section>
  );
}
