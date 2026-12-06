import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Banknote,
  Check,
  FileText,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  Wallet,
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
  sent: 'Sent',
  accepted: 'Accepted',
  declined: 'Declined',
  invoiced: 'Invoiced',
  partial: 'Partial',
  void: 'Void',
  overdue: 'Overdue',
};

type FinanceTab = 'expenses' | 'clients' | 'documents' | 'payments' | 'aging';

interface FinanceClient {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  billingAddress: string | null;
  notes: string | null;
}

interface FinanceLineItem {
  id?: number;
  description: string;
  quantity: number;
  unitPriceCents: number;
  amountCents?: number;
}

interface FinanceDocument {
  id: number;
  docType: 'quote' | 'order' | 'invoice';
  docNumber: string;
  clientId: number;
  projectId: number | null;
  status: string;
  issueDate: string;
  dueDate: string | null;
  currency: string;
  taxRateBps: number;
  notes: string | null;
  terms: string | null;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  amountPaidCents: number;
  clientName?: string | null;
  projectTitle?: string | null;
  balanceCents?: number;
  lineItems?: FinanceLineItem[];
}

interface FinancePayment {
  id: number;
  documentId: number;
  amountCents: number;
  currency: string;
  paidOn: string;
  method: string;
  reference: string | null;
  docNumber?: string | null;
  clientName?: string | null;
}

interface AgingSummary {
  currency: string;
  buckets: {
    current: number;
    days1to30: number;
    days31to60: number;
    days61to90: number;
    over90: number;
    totalOutstanding: number;
  };
  invoices: FinanceDocument[];
}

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

  const [tab, setTab] = useState<FinanceTab>('expenses');
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [expenses, setExpenses] = useState<FinanceExpense[]>([]);
  const [clients, setClients] = useState<FinanceClient[]>([]);
  const [documents, setDocuments] = useState<FinanceDocument[]>([]);
  const [payments, setPayments] = useState<FinancePayment[]>([]);
  const [aging, setAging] = useState<AgingSummary | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [docTypeFilter, setDocTypeFilter] = useState<string>('all');

  // Expense form
  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [projectId, setProjectId] = useState<string>('');
  const [incurredOn, setIncurredOn] = useState(() => new Date().toISOString().slice(0, 10));
  const [budgetEdits, setBudgetEdits] = useState<Record<number, string>>({});

  // Client form
  const [clientFormOpen, setClientFormOpen] = useState(false);
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientCompany, setClientCompany] = useState('');

  // Document form
  const [docFormOpen, setDocFormOpen] = useState(false);
  const [docType, setDocType] = useState<'quote' | 'order' | 'invoice'>('invoice');
  const [docClientId, setDocClientId] = useState('');
  const [docProjectId, setDocProjectId] = useState('');
  const [docIssueDate, setDocIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [docDueDate, setDocDueDate] = useState('');
  const [docTaxBps, setDocTaxBps] = useState('0');
  const [lineItems, setLineItems] = useState<Array<{ description: string; quantity: string; unitPrice: string }>>([
    { description: '', quantity: '1', unitPrice: '' },
  ]);

  // Payment form
  const [payFormOpen, setPayFormOpen] = useState(false);
  const [payDocId, setPayDocId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payMethod, setPayMethod] = useState('bank');
  const [payRef, setPayRef] = useState('');

  const loadExpenses = useCallback(async () => {
    const qs = new URLSearchParams();
    if (statusFilter !== 'all') qs.set('status', statusFilter);
    if (projectFilter !== 'all') qs.set('projectId', projectFilter);
    const [sum, list] = await Promise.all([
      apiFetch<FinanceSummary>('/api/finance/summary'),
      apiFetch<{ expenses: FinanceExpense[] }>(`/api/finance/expenses${qs.toString() ? `?${qs}` : ''}`),
    ]);
    setSummary(sum);
    setExpenses(list.expenses);
    const edits: Record<number, string> = {};
    for (const row of sum.byProject) {
      edits[row.projectId] = (row.budgetCents / 100).toFixed(2);
    }
    setBudgetEdits(edits);
  }, [statusFilter, projectFilter]);

  const loadClients = useCallback(async () => {
    const res = await apiFetch<{ clients: FinanceClient[] }>('/api/finance/clients');
    setClients(res.clients);
  }, []);

  const loadDocuments = useCallback(async () => {
    const qs = new URLSearchParams();
    if (docTypeFilter !== 'all') qs.set('docType', docTypeFilter);
    const res = await apiFetch<{ documents: FinanceDocument[] }>(
      `/api/finance/documents${qs.toString() ? `?${qs}` : ''}`,
    );
    setDocuments(res.documents);
  }, [docTypeFilter]);

  const loadPayments = useCallback(async () => {
    const res = await apiFetch<{ payments: FinancePayment[] }>('/api/finance/payments');
    setPayments(res.payments);
  }, []);

  const loadAging = useCallback(async () => {
    const res = await apiFetch<AgingSummary>('/api/finance/aging');
    setAging(res);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === 'expenses') await loadExpenses();
      else if (tab === 'clients') await loadClients();
      else if (tab === 'documents') {
        await Promise.all([loadDocuments(), loadClients()]);
      } else if (tab === 'payments') {
        await Promise.all([loadPayments(), loadDocuments()]);
      } else if (tab === 'aging') await loadAging();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load finance data');
    } finally {
      setLoading(false);
    }
  }, [tab, loadExpenses, loadClients, loadDocuments, loadPayments, loadAging]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!projectId && activeProjects[0]) setProjectId(String(activeProjects[0].id));
  }, [activeProjects, projectId]);

  const handleCreateExpense = async (e: React.FormEvent) => {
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

  const handleStatus = async (id: number, status: 'approved' | 'rejected' | 'paid' | 'pending') => {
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

  const handleDeleteExpense = async (id: number) => {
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

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) {
      setError('Client name is required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/finance/clients', {
        method: 'POST',
        body: JSON.stringify({
          name: clientName.trim(),
          email: clientEmail.trim() || null,
          phone: clientPhone.trim() || null,
          company: clientCompany.trim() || null,
        }),
      });
      setSuccess('Client created.');
      setClientFormOpen(false);
      setClientName('');
      setClientEmail('');
      setClientPhone('');
      setClientCompany('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create client');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteClient = async (id: number) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/finance/clients/${id}`, { method: 'DELETE' });
      setSuccess('Client removed.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete client');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docClientId) {
      setError('Select a client.');
      return;
    }
    const items = lineItems
      .map((li) => ({
        description: li.description.trim(),
        quantity: Number(li.quantity) || 1,
        unitPriceCents: parseAmountToCents(li.unitPrice) ?? 0,
      }))
      .filter((li) => li.description && li.unitPriceCents >= 0);
    if (items.length === 0) {
      setError('Add at least one line item with description and price.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/finance/documents', {
        method: 'POST',
        body: JSON.stringify({
          docType,
          clientId: Number(docClientId),
          projectId: docProjectId ? Number(docProjectId) : null,
          issueDate: docIssueDate,
          dueDate: docDueDate || null,
          taxRateBps: Math.round(Number(docTaxBps) || 0),
          status: 'draft',
          lineItems: items,
        }),
      });
      setSuccess(`${docType.charAt(0).toUpperCase() + docType.slice(1)} created.`);
      setDocFormOpen(false);
      setLineItems([{ description: '', quantity: '1', unitPrice: '' }]);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create document');
    } finally {
      setBusy(false);
    }
  };

  const handleConvert = async (id: number, targetType: 'order' | 'invoice') => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/finance/documents/${id}/convert`, {
        method: 'POST',
        body: JSON.stringify({ targetType }),
      });
      setSuccess(`Converted to ${targetType}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to convert');
    } finally {
      setBusy(false);
    }
  };

  const handleDocStatus = async (id: number, status: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/finance/documents/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setSuccess(`Status updated to ${STATUS_LABEL[status] ?? status}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDocument = async (id: number) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/finance/documents/${id}`, { method: 'DELETE' });
      setSuccess('Document removed.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const cents = parseAmountToCents(payAmount);
    if (!payDocId || cents == null || cents <= 0) {
      setError('Select an invoice and enter a valid amount.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/finance/payments', {
        method: 'POST',
        body: JSON.stringify({
          documentId: Number(payDocId),
          amountCents: cents,
          paidOn: payDate,
          method: payMethod,
          reference: payRef.trim() || null,
        }),
      });
      setSuccess('Payment recorded.');
      setPayFormOpen(false);
      setPayAmount('');
      setPayRef('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: FinanceTab; label: string; icon: typeof Wallet }> = [
    { id: 'expenses', label: 'Expenses', icon: Wallet },
    { id: 'clients', label: 'Clients', icon: Users },
    { id: 'documents', label: 'Quotes & Invoices', icon: FileText },
    { id: 'payments', label: 'Payments', icon: Banknote },
    { id: 'aging', label: 'Aging', icon: FileText },
  ];

  const openInvoices = documents.filter(
    (d) => d.docType === 'invoice' && d.status !== 'paid' && d.status !== 'void' && d.status !== 'draft',
  );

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
            Budgets, expenses, and invoicing (SZL) — your Express Invoice workspace.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            Refresh
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-stone-100/80 dark:bg-slate-900/80 border border-stone-200/80 dark:border-slate-800">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                'min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer',
                tab === t.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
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

      {/* -------- EXPENSES -------- */}
      {tab === 'expenses' && (
        <>
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setFormOpen((o) => !o)}>
              <Plus className="h-3.5 w-3.5" /> New expense
            </Button>
          </div>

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
              <form onSubmit={handleCreateExpense} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                    <Banknote className="h-3.5 w-3.5" /> Submit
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
                  {['draft', 'pending', 'approved', 'rejected', 'paid'].map((k) => (
                    <option key={k} value={k}>{STATUS_LABEL[k]}</option>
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
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void handleDeleteExpense(exp.id)}>
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* -------- CLIENTS -------- */}
      {tab === 'clients' && (
        <>
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setClientFormOpen((o) => !o)}>
              <Plus className="h-3.5 w-3.5" /> New client
            </Button>
          </div>
          {clientFormOpen && (
            <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5">
              <h2 className="font-display text-base font-semibold mb-3">Add client</h2>
              <form onSubmit={handleCreateClient} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Name *</label>
                  <Input required value={clientName} onChange={(e) => setClientName(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Company</label>
                  <Input value={clientCompany} onChange={(e) => setClientCompany(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Email</label>
                  <Input type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Phone</label>
                  <Input value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} />
                </div>
                <div className="sm:col-span-2 flex gap-2">
                  <Button type="submit" disabled={busy}>Save client</Button>
                  <Button type="button" variant="secondary" onClick={() => setClientFormOpen(false)}>Cancel</Button>
                </div>
              </form>
            </section>
          )}
          <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
            {loading && clients.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading clients…</div>
            ) : clients.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No clients yet. Add your first customer.</div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-slate-800">
                {clients.map((c) => (
                  <div key={c.id} className="px-4 sm:px-5 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{c.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {[c.company, c.email, c.phone].filter(Boolean).join(' · ') || 'No contact details'}
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void handleDeleteClient(c.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* -------- DOCUMENTS -------- */}
      {tab === 'documents' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Select value={docTypeFilter} onChange={(e) => setDocTypeFilter(e.target.value)} className="text-xs w-36">
              <option value="all">All types</option>
              <option value="quote">Quotes</option>
              <option value="order">Orders</option>
              <option value="invoice">Invoices</option>
            </Select>
            <Button size="sm" onClick={() => setDocFormOpen((o) => !o)}>
              <Plus className="h-3.5 w-3.5" /> New document
            </Button>
          </div>

          {docFormOpen && (
            <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5 space-y-3">
              <h2 className="font-display text-base font-semibold">New quote / order / invoice</h2>
              <form onSubmit={handleCreateDocument} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Type</label>
                    <Select value={docType} onChange={(e) => setDocType(e.target.value as 'quote' | 'order' | 'invoice')}>
                      <option value="quote">Quote</option>
                      <option value="order">Sales order</option>
                      <option value="invoice">Invoice</option>
                    </Select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Client *</label>
                    <Select required value={docClientId} onChange={(e) => setDocClientId(e.target.value)}>
                      <option value="">Select client</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Project (optional)</label>
                    <Select value={docProjectId} onChange={(e) => setDocProjectId(e.target.value)}>
                      <option value="">None</option>
                      {activeProjects.map((p) => (
                        <option key={p.id} value={p.id}>{p.title}</option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Issue date</label>
                    <Input type="date" value={docIssueDate} onChange={(e) => setDocIssueDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Due date</label>
                    <Input type="date" value={docDueDate} onChange={(e) => setDocDueDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Tax (bps, e.g. 1500 = 15%)</label>
                    <Input value={docTaxBps} onChange={(e) => setDocTaxBps(e.target.value)} inputMode="numeric" />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">Line items</div>
                  {lineItems.map((li, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2">
                      <div className="col-span-6">
                        <Input
                          placeholder="Description"
                          value={li.description}
                          onChange={(e) => {
                            const next = [...lineItems];
                            next[idx] = { ...next[idx], description: e.target.value };
                            setLineItems(next);
                          }}
                        />
                      </div>
                      <div className="col-span-2">
                        <Input
                          placeholder="Qty"
                          value={li.quantity}
                          onChange={(e) => {
                            const next = [...lineItems];
                            next[idx] = { ...next[idx], quantity: e.target.value };
                            setLineItems(next);
                          }}
                        />
                      </div>
                      <div className="col-span-3">
                        <Input
                          placeholder="Unit price"
                          value={li.unitPrice}
                          onChange={(e) => {
                            const next = [...lineItems];
                            next[idx] = { ...next[idx], unitPrice: e.target.value };
                            setLineItems(next);
                          }}
                          inputMode="decimal"
                        />
                      </div>
                      <div className="col-span-1 flex items-center">
                        {lineItems.length > 1 && (
                          <button
                            type="button"
                            className="text-slate-400 hover:text-red-500 cursor-pointer"
                            onClick={() => setLineItems(lineItems.filter((_, i) => i !== idx))}
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setLineItems([...lineItems, { description: '', quantity: '1', unitPrice: '' }])}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add line
                  </Button>
                </div>

                <div className="flex gap-2">
                  <Button type="submit" disabled={busy}>Create {docType}</Button>
                  <Button type="button" variant="secondary" onClick={() => setDocFormOpen(false)}>Cancel</Button>
                </div>
              </form>
            </section>
          )}

          <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
            {loading && documents.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading documents…</div>
            ) : documents.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No quotes, orders or invoices yet.</div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-slate-800">
                {documents.map((doc) => (
                  <div key={doc.id} className="px-4 sm:px-5 py-3 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {doc.docNumber}{' '}
                          <span className="text-xs font-normal text-slate-500 capitalize">({doc.docType})</span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {doc.clientName ?? 'Client'} · {formatShortDate(doc.issueDate)}
                          {doc.dueDate ? ` · Due ${formatShortDate(doc.dueDate)}` : ''}
                          {doc.projectTitle ? ` · ${doc.projectTitle}` : ''}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-semibold tabular-nums">
                          {formatMoney(doc.totalCents, doc.currency)}
                        </div>
                        <div className="text-[11px] font-medium capitalize text-slate-500">
                          {STATUS_LABEL[doc.status] ?? doc.status}
                          {doc.amountPaidCents > 0 && doc.docType === 'invoice'
                            ? ` · Paid ${formatMoney(doc.amountPaidCents)}`
                            : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {doc.status === 'draft' && (
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleDocStatus(doc.id, 'sent')}>
                          Mark sent
                        </Button>
                      )}
                      {doc.docType === 'quote' && doc.status !== 'invoiced' && (
                        <>
                          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleConvert(doc.id, 'order')}>
                            → Order
                          </Button>
                          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleConvert(doc.id, 'invoice')}>
                            → Invoice
                          </Button>
                        </>
                      )}
                      {doc.docType === 'order' && doc.status !== 'invoiced' && (
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleConvert(doc.id, 'invoice')}>
                          → Invoice
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void handleDeleteDocument(doc.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* -------- PAYMENTS -------- */}
      {tab === 'payments' && (
        <>
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setPayFormOpen((o) => !o)}>
              <Plus className="h-3.5 w-3.5" /> Record payment
            </Button>
          </div>
          {payFormOpen && (
            <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5">
              <h2 className="font-display text-base font-semibold mb-3">Apply payment</h2>
              <form onSubmit={handleCreatePayment} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Invoice *</label>
                  <Select required value={payDocId} onChange={(e) => setPayDocId(e.target.value)}>
                    <option value="">Select open invoice</option>
                    {openInvoices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.docNumber} — {d.clientName} ({formatMoney(d.balanceCents ?? d.totalCents - d.amountPaidCents)})
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Amount (SZL)</label>
                  <Input required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} inputMode="decimal" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Paid on</label>
                  <Input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Method</label>
                  <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                    <option value="bank">Bank transfer</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="mobile">Mobile money</option>
                    <option value="other">Other</option>
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Reference</label>
                  <Input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Txn / cheque no." />
                </div>
                <div className="sm:col-span-2 flex gap-2">
                  <Button type="submit" disabled={busy}>Record payment</Button>
                  <Button type="button" variant="secondary" onClick={() => setPayFormOpen(false)}>Cancel</Button>
                </div>
              </form>
            </section>
          )}
          <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
            {loading && payments.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading payments…</div>
            ) : payments.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No payments recorded yet.</div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-slate-800">
                {payments.map((p) => (
                  <div key={p.id} className="px-4 sm:px-5 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium">{p.docNumber ?? `Doc #${p.documentId}`}</div>
                      <div className="text-xs text-slate-500">
                        {p.clientName ?? 'Client'} · {formatShortDate(p.paidOn)} · {p.method}
                        {p.reference ? ` · ${p.reference}` : ''}
                      </div>
                    </div>
                    <div className="text-sm font-semibold tabular-nums">{formatMoney(p.amountCents, p.currency)}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* -------- AGING -------- */}
      {tab === 'aging' && (
        <>
          {aging && (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {[
                { label: 'Current', value: aging.buckets.current },
                { label: '1–30 days', value: aging.buckets.days1to30 },
                { label: '31–60 days', value: aging.buckets.days31to60 },
                { label: '61–90 days', value: aging.buckets.days61to90 },
                { label: '90+ days', value: aging.buckets.over90 },
                { label: 'Total outstanding', value: aging.buckets.totalOutstanding },
              ].map((card) => (
                <div
                  key={card.label}
                  className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4"
                >
                  <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {card.label}
                  </div>
                  <div className="mt-1 font-display text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatMoney(card.value, aging.currency)}
                  </div>
                </div>
              ))}
            </div>
          )}
          <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-stone-200/80 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">Open invoices</h2>
            </div>
            {loading && !aging ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading aging…</div>
            ) : !aging || aging.invoices.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No outstanding invoices.</div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-slate-800">
                {aging.invoices.map((inv) => (
                  <div key={inv.id} className="px-4 sm:px-5 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium">{inv.docNumber}</div>
                      <div className="text-xs text-slate-500">
                        {inv.clientName} · Issued {formatShortDate(inv.issueDate)}
                        {inv.dueDate ? ` · Due ${formatShortDate(inv.dueDate)}` : ''}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold tabular-nums">
                        {formatMoney(inv.balanceCents ?? inv.totalCents - inv.amountPaidCents)}
                      </div>
                      <div className="text-[11px] text-slate-500 capitalize">{STATUS_LABEL[inv.status] ?? inv.status}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </motion.div>
  );
}
