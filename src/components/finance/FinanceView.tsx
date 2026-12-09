import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Banknote,
  Check,
  Download,
  FileText,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiDownload, apiFetch } from '../../lib/api';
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
      setError(err instanceof Error ? err.message : 'Failed to delete');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBudget = async (projectId: number) => {
    const raw = budgetEdits[projectId];
    const cents = parseAmountToCents(raw ?? '');
    if (cents == null) {
      setError('Enter a valid budget amount.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/finance/projects/${projectId}/budget`, {
        method: 'PUT',
        body: JSON.stringify({ budgetCents: cents }),
      });
      setSuccess('Budget updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save budget');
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

  const handleCreateDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    const items = lineItems
      .filter((li) => li.description.trim())
      .map((li) => ({
        description: li.description.trim(),
        quantity: Number(li.quantity) || 1,
        unitPriceCents: parseAmountToCents(li.unitPrice) ?? 0,
      }));
    if (items.length === 0) {
      setError('Add at least one line item.');
      return;
    }
    if (!docClientId) {
      setError('Select a client.');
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
          taxRateBps: Number(docTaxBps) || 0,
          lineItems: items,
        }),
      });
      setSuccess(`${docType} created.`);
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

  const handleDownloadPdf = async (id: number, docNumber: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiDownload(`/api/finance/documents/${id}/pdf`, `${docNumber}.pdf`);
      setSuccess('PDF downloaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download PDF');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDocument = async (id: number) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/finance/documents/${id}`, { method: 'DELETE' });
      setSuccess('Document deleted.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const cents = parseAmountToCents(payAmount);
    if (!payDocId || cents == null || cents <= 0) {
      setError('Document and a valid amount are required.');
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

  const tabs: { id: FinanceTab; label: string }[] = [
    { id: 'expenses', label: 'Expenses' },
    { id: 'clients', label: 'Clients' },
    { id: 'documents', label: 'Quotes & Invoices' },
    { id: 'payments', label: 'Payments' },
    { id: 'aging', label: 'Aging' },
  ];
    return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-6 sm:space-y-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
            Finance
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Expenses, clients, quotes, orders, invoices & payments
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="w-40"
          >
            <option value="all">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.title}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="secondary" disabled={busy || loading} onClick={() => void load()}>
            <RefreshCw className={cn('h-3.5 w-3.5', (busy || loading) && 'animate-spin')} />
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-950/30 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-900/50 dark:bg-emerald-950/30 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
          {success}
        </div>
      )}

      {summary && tab === 'expenses' && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#11161F] p-3">
            <div className="text-xs text-slate-500">Pending expenses</div>
            <div className="text-lg font-semibold tabular-nums">
              {formatMoney(summary.pendingExpensesCents ?? 0)}
            </div>
          </div>
          <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#11161F] p-3">
            <div className="text-xs text-slate-500">Approved</div>
            <div className="text-lg font-semibold tabular-nums">
              {formatMoney(summary.approvedExpensesCents ?? 0)}
            </div>
          </div>
          <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#11161F] p-3">
            <div className="text-xs text-slate-500">Paid this month</div>
            <div className="text-lg font-semibold tabular-nums">
              {formatMoney(summary.paidThisMonthCents ?? 0)}
            </div>
          </div>
          <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#11161F] p-3">
            <div className="text-xs text-slate-500">Projects</div>
            <div className="text-lg font-semibold tabular-nums">{summary.byProject?.length ?? 0}</div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1 border-b border-stone-200 dark:border-slate-800 pb-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-medium transition',
              tab === t.id
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 hover:bg-stone-100 dark:text-slate-400 dark:hover:bg-slate-800',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* -------- EXPENSES -------- */}
      {tab === 'expenses' && (
        <>
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setFormOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> New expense
            </Button>
          </div>

          {formOpen && (
            <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-medium text-slate-900 dark:text-slate-100">New expense</h2>
                <button type="button" onClick={() => setFormOpen(false)} className="text-slate-400 hover:text-slate-700">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={(e) => void handleCreateExpense(e)} className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input required placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
                <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </Select>
                <Input
                  type="number"
                  step="0.01"
                  required
                  placeholder="Amount (SZL)"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
                <Input type="date" value={incurredOn} onChange={(e) => setIncurredOn(e.target.value)} />
                <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  <option value="">Select project</option>
                  {activeProjects.map((p) => (
                    <option key={p.id} value={String(p.id)}>{p.title}</option>
                  ))}
                </Select>
                <Input
                  placeholder="Description (optional)"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="md:col-span-2"
                />
                <div className="md:col-span-2 flex gap-2">
                  <Button type="submit" disabled={busy}>Submit expense</Button>
                  <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>Cancel</Button>
                </div>
              </form>
            </section>
          )}

          <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-stone-200/80 dark:border-slate-800 flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-semibold">Expenses</h2>
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="ml-auto w-36">
                <option value="all">All statuses</option>
                {Object.entries(STATUS_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </Select>
            </div>
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading…</div>
            ) : expenses.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No expenses yet.</div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-slate-800">
                {expenses.map((ex) => (
                  <div key={ex.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{ex.title}</div>
                      <div className="text-xs text-slate-500">
                        {ex.category} · {formatShortDate(ex.incurredOn)} · {STATUS_LABEL[ex.status] ?? ex.status}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold tabular-nums">{formatMoney(ex.amountCents)}</span>
                      {canManage && ex.status === 'pending' && (
                        <>
                          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleStatus(ex.id, 'approved')}>
                            <Check className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void handleStatus(ex.id, 'rejected')}>
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                      {canManage && (
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void handleDeleteExpense(ex.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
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
            <Button size="sm" onClick={() => setClientFormOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> New client
            </Button>
          </div>
          {clientFormOpen && (
            <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-medium">New client</h2>
                <button type="button" onClick={() => setClientFormOpen(false)}><X className="h-4 w-4 text-slate-400" /></button>
              </div>
              <form onSubmit={(e) => void handleCreateClient(e)} className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input required value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Name *" />
                <Input value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} placeholder="Email" />
                <Input value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} placeholder="Phone" />
                <Input value={clientCompany} onChange={(e) => setClientCompany(e.target.value)} placeholder="Company" />
                <div className="md:col-span-2 flex gap-2">
                  <Button type="submit" disabled={busy}>Create client</Button>
                  <Button type="button" variant="secondary" onClick={() => setClientFormOpen(false)}>Cancel</Button>
                </div>
              </form>
            </section>
          )}
          <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-stone-200/80 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">Clients ({clients.length})</h2>
            </div>
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading…</div>
            ) : clients.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No clients yet.</div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-slate-800">
                {clients.map((c) => (
                  <div key={c.id} className="px-4 sm:px-5 py-3">
                    <div className="text-sm font-medium">{c.name}</div>
                    <div className="text-xs text-slate-500">
                      {[c.company, c.email, c.phone].filter(Boolean).join(' · ') || '—'}
                    </div>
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
            <Select value={docTypeFilter} onChange={(e) => setDocTypeFilter(e.target.value)} className="w-40">
              <option value="all">All types</option>
              <option value="quote">Quotes</option>
              <option value="order">Orders</option>
              <option value="invoice">Invoices</option>
            </Select>
            <Button size="sm" onClick={() => setDocFormOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> New document
            </Button>
          </div>

          {docFormOpen && (
            <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-medium">New {docType}</h2>
                <button type="button" onClick={() => setDocFormOpen(false)}><X className="h-4 w-4 text-slate-400" /></button>
              </div>
              <form onSubmit={(e) => void handleCreateDocument(e)} className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <Select value={docType} onChange={(e) => setDocType(e.target.value as 'quote' | 'order' | 'invoice')}>
                    <option value="quote">Quote</option>
                    <option value="order">Order</option>
                    <option value="invoice">Invoice</option>
                  </Select>
                  <Select value={docClientId} onChange={(e) => setDocClientId(e.target.value)}>
                    <option value="">Client *</option>
                    {clients.map((c) => (
                      <option key={c.id} value={String(c.id)}>{c.name}</option>
                    ))}
                  </Select>
                  <Select value={docProjectId} onChange={(e) => setDocProjectId(e.target.value)}>
                    <option value="">Project (optional)</option>
                    {activeProjects.map((p) => (
                      <option key={p.id} value={String(p.id)}>{p.title}</option>
                    ))}
                  </Select>
                  <div>
                    <label className="block text-xs font-medium mb-1">Issue date</label>
                    <Input type="date" value={docIssueDate} onChange={(e) => setDocIssueDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Due date</label>
                    <Input type="date" value={docDueDate} onChange={(e) => setDocDueDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Tax (bps)</label>
                    <Input value={docTaxBps} onChange={(e) => setDocTaxBps(e.target.value)} placeholder="0" />
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-medium">Line items</div>
                  {lineItems.map((li, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2">
                      <Input
                        className="col-span-6"
                        placeholder="Description"
                        value={li.description}
                        onChange={(e) => {
                          const next = [...lineItems];
                          next[idx] = { ...next[idx], description: e.target.value };
                          setLineItems(next);
                        }}
                      />
                      <Input
                        className="col-span-2"
                        type="number"
                        placeholder="Qty"
                        value={li.quantity}
                        onChange={(e) => {
                          const next = [...lineItems];
                          next[idx] = { ...next[idx], quantity: e.target.value };
                          setLineItems(next);
                        }}
                      />
                      <Input
                        className="col-span-3"
                        placeholder="Unit price"
                        value={li.unitPrice}
                        onChange={(e) => {
                          const next = [...lineItems];
                          next[idx] = { ...next[idx], unitPrice: e.target.value };
                          setLineItems(next);
                        }}
                      />
                      <button
                        type="button"
                        className="col-span-1 text-slate-400 hover:text-red-500"
                        onClick={() => setLineItems(lineItems.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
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
            <div className="px-4 sm:px-5 py-3 border-b border-stone-200/80 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">Documents ({documents.length})</h2>
            </div>
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading…</div>
            ) : documents.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No documents yet.</div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-slate-800">
                {documents.map((doc) => (
                  <div key={doc.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium">
                        {doc.docNumber}{' '}
                        <span className="text-xs font-normal text-slate-500 capitalize">({doc.docType})</span>
                      </div>
                      <div className="text-xs text-slate-500">
                        {doc.clientName} · {formatShortDate(doc.issueDate)}
                        {doc.dueDate ? ` · Due ${formatShortDate(doc.dueDate)}` : ''} · {STATUS_LABEL[doc.status] ?? doc.status}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold tabular-nums">{formatMoney(doc.totalCents, doc.currency)}</span>
                      {doc.docType === 'quote' && (
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleConvert(doc.id, 'order')}>
                          → Order
                        </Button>
                      )}
                      {(doc.docType === 'quote' || doc.docType === 'order') && (
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void handleConvert(doc.id, 'invoice')}>
                          → Invoice
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void handleDownloadPdf(doc.id, doc.docNumber)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        PDF
                      </Button>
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
            <Button size="sm" onClick={() => setPayFormOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Record payment
            </Button>
          </div>
          {payFormOpen && (
            <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-medium">Record payment</h2>
                <button type="button" onClick={() => setPayFormOpen(false)}><X className="h-4 w-4 text-slate-400" /></button>
              </div>
              <form onSubmit={(e) => void handleRecordPayment(e)} className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Select value={payDocId} onChange={(e) => setPayDocId(e.target.value)}>
                  <option value="">Invoice *</option>
                  {documents.filter((d) => d.docType === 'invoice').map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {d.docNumber} — {formatMoney(d.balanceCents ?? d.totalCents - d.amountPaidCents, d.currency)}
                    </option>
                  ))}
                </Select>
                <Input type="number" step="0.01" required placeholder="Amount" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
                <Input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
                <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                  <option value="bank">Bank transfer</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="mobile">Mobile money</option>
                  <option value="other">Other</option>
                </Select>
                <Input className="md:col-span-2" placeholder="Reference (optional)" value={payRef} onChange={(e) => setPayRef(e.target.value)} />
                <div className="md:col-span-2 flex gap-2">
                  <Button type="submit" disabled={busy}>Record payment</Button>
                  <Button type="button" variant="secondary" onClick={() => setPayFormOpen(false)}>Cancel</Button>
                </div>
              </form>
            </section>
          )}
          <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-stone-200/80 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold">Payments ({payments.length})</h2>
            </div>
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading…</div>
            ) : payments.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No payments yet.</div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-slate-800">
                {payments.map((p) => (
                  <div key={p.id} className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium">{p.docNumber ?? `Doc #${p.documentId}`}</div>
                      <div className="text-xs text-slate-500">
                        {p.clientName} · {formatShortDate(p.paidOn)} · {p.method}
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
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'Current', value: aging.buckets.current },
                { label: '1–30 days', value: aging.buckets.days1to30 },
                { label: '31–60 days', value: aging.buckets.days31to60 },
                { label: '61–90 days', value: aging.buckets.days61to90 },
                { label: '90+ days', value: aging.buckets.over90 },
                { label: 'Total', value: aging.buckets.totalOutstanding },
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
