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
  status: string;
  clientId: number | null;
  projectId: number | null;
  issueDate: string | null;
  dueDate: string | null;
  currency: string;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  amountPaidCents: number;
  balanceCents: number;
  notes: string | null;
  terms: string | null;
  clientName?: string | null;
  projectName?: string | null;
  projectTitle?: string | null;
  lineItems?: FinanceLineItem[];
}

interface FinancePayment {
  id: number;
  documentId: number;
  amountCents: number;
  paidOn: string;
  method: string | null;
  reference: string | null;
  notes: string | null;
  docNumber?: string;
}

function formatMoney(cents: number, currency = 'SZL') {
  return new Intl.NumberFormat('en-SZ', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(cents / 100);
}

export function FinanceViewBody({
  currentUser,
  projects,
  hideTabs = false,
  initialTab = 'expenses',
  initialDocType = 'all',
  sectionKey,
}: {
  currentUser: Profile;
  projects: Project[];
  hideTabs?: boolean;
  initialTab?: FinanceTab | string;
  initialDocType?: 'all' | 'quote' | 'order' | 'invoice' | string;
  sectionKey?: string;
}) {
  const resolvedTab = (['expenses', 'clients', 'documents', 'payments', 'aging'].includes(String(initialTab))
    ? (initialTab as FinanceTab)
    : 'expenses');
  const [tab, setTab] = useState<FinanceTab>(resolvedTab);
  const [docTypeFilter, setDocTypeFilter] = useState<'all' | 'quote' | 'order' | 'invoice'>(
    (['quote', 'order', 'invoice'].includes(String(initialDocType)) ? (initialDocType as any) : 'all')
  );
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [expenses, setExpenses] = useState<FinanceExpense[]>([]);
  const [clients, setClients] = useState<FinanceClient[]>([]);
  const [documents, setDocuments] = useState<FinanceDocument[]>([]);
  const [payments, setPayments] = useState<FinancePayment[]>([]);
  const [aging, setAging] = useState<{ bucket: string; totalCents: number; count: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [projectFilter, setProjectFilter] = useState<string>('all');

  useEffect(() => {
    if (sectionKey) {
      if (['quotes', 'orders', 'invoices'].includes(sectionKey)) {
        setTab('documents');
        setDocTypeFilter(sectionKey === 'quotes' ? 'quote' : sectionKey === 'orders' ? 'order' : 'invoice');
      } else if (['expenses', 'clients', 'payments', 'aging'].includes(sectionKey)) {
        setTab(sectionKey as FinanceTab);
      }
    } else if (initialTab) {
      const t = String(initialTab);
      if (['expenses', 'clients', 'documents', 'payments', 'aging'].includes(t)) setTab(t as FinanceTab);
    }
  }, [sectionKey, initialTab]);

  // Expense form
  const [expCategory, setExpCategory] = useState(CATEGORIES[0]);
  const [expAmount, setExpAmount] = useState('');
  const [expDesc, setExpDesc] = useState('');
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expProjectId, setExpProjectId] = useState<string>('');

  // Client form
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientCompany, setClientCompany] = useState('');

  // Document form
  const [docType, setDocType] = useState<'quote' | 'order' | 'invoice'>(
    (['quote', 'order', 'invoice'].includes(String(initialDocType)) ? (initialDocType as any) : 'quote')
  );
  const [docClientId, setDocClientId] = useState('');
  const [docProjectId, setDocProjectId] = useState('');
  const [docIssueDate, setDocIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [docDueDate, setDocDueDate] = useState('');
  const [docNotes, setDocNotes] = useState('');
  const [docTerms, setDocTerms] = useState('');
  const [lineItems, setLineItems] = useState<FinanceLineItem[]>([
    { description: '', quantity: 1, unitPriceCents: 0 },
  ]);

  // Payment form
  const [payDocId, setPayDocId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payMethod, setPayMethod] = useState('bank');
  const [payRef, setPayRef] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (projectFilter !== 'all') qs.set('projectId', projectFilter);
      const [s, eWrap, cWrap, dWrap, pWrap, a] = await Promise.all([
        apiFetch<FinanceSummary>(`/api/finance/summary?${qs}`),
        apiFetch<{ expenses: FinanceExpense[] } | FinanceExpense[]>(`/api/finance/expenses?${qs}`),
        apiFetch<{ clients: FinanceClient[] } | FinanceClient[]>('/api/finance/clients'),
        apiFetch<{ documents: FinanceDocument[] } | FinanceDocument[]>(`/api/finance/documents?${qs}`),
        apiFetch<{ payments: FinancePayment[] } | FinancePayment[]>('/api/finance/payments'),
        apiFetch<any>('/api/finance/aging'),
      ]);
      setSummary(s);
      setExpenses(Array.isArray(eWrap) ? eWrap : (eWrap?.expenses ?? []));
      setClients(Array.isArray(cWrap) ? cWrap : (cWrap?.clients ?? []));
      setDocuments(Array.isArray(dWrap) ? dWrap : (dWrap?.documents ?? []));
      setPayments(Array.isArray(pWrap) ? pWrap : (pWrap?.payments ?? []));
      if (Array.isArray(a)) {
        setAging(a);
      } else if (a && typeof a === 'object') {
        setAging([
          { bucket: 'Current', totalCents: a.currentCents ?? a.current ?? 0, count: 0 },
          { bucket: '1–30 days', totalCents: a.days1to30Cents ?? a.days1to30 ?? 0, count: 0 },
          { bucket: '31–60', totalCents: a.days31to60Cents ?? a.days31to60 ?? 0, count: 0 },
          { bucket: '61–90', totalCents: a.days61to90Cents ?? a.days61to90 ?? 0, count: 0 },
          { bucket: '90+', totalCents: a.days90PlusCents ?? a.over90 ?? 0, count: 0 },
        ]);
      } else {
        setAging([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load finance data');
    } finally {
      setBusy(false);
    }
  }, [projectFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateExpense = async () => {
    setBusy(true);
    setError(null);
    try {
      const amountCents = Math.round(parseFloat(expAmount || '0') * 100);
      if (!expDesc.trim() || amountCents <= 0 || !expProjectId) {
        setError('Project, description and amount are required');
        return;
      }
      await apiFetch('/api/finance/expenses', {
        method: 'POST',
        body: JSON.stringify({
          category: expCategory,
          title: expDesc.trim(),
          description: expDesc.trim(),
          amountCents,
          incurredOn: expDate,
          projectId: Number(expProjectId),
        }),
      });
      setSuccess('Expense submitted.');
      setExpDesc('');
      setExpAmount('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create expense');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveExpense = async (id: number) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/finance/expenses/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'approved' }),
      });
      setSuccess('Expense approved.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve');
    } finally {
      setBusy(false);
    }
  };

  const handleRejectExpense = async (id: number) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/finance/expenses/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'rejected' }),
      });
      setSuccess('Expense rejected.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteExpense = async (id: number) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/finance/expenses/${id}`, { method: 'DELETE' });
      setSuccess('Expense deleted.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateClient = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!clientName.trim()) {
        setError('Client name is required');
        return;
      }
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

  const handleCreateDocument = async () => {
    setBusy(true);
    setError(null);
    try {
      const items = lineItems.filter((li) => li.description.trim());
      if (items.length === 0 || !docClientId) {
        setError('Client and at least one line item are required');
        return;
      }
      await apiFetch('/api/finance/documents', {
        method: 'POST',
        body: JSON.stringify({
          docType,
          clientId: Number(docClientId),
          projectId: docProjectId ? Number(docProjectId) : null,
          issueDate: docIssueDate || null,
          dueDate: docDueDate || null,
          notes: docNotes.trim() || null,
          terms: docTerms.trim() || null,
          lineItems: items.map((li) => ({
            description: li.description.trim(),
            quantity: li.quantity,
            unitPriceCents: li.unitPriceCents,
          })),
        }),
      });
      setSuccess(`${docType} created.`);
      setLineItems([{ description: '', quantity: 1, unitPriceCents: 0 }]);
      setDocNotes('');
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

  const handleRecordPayment = async () => {
    setBusy(true);
    setError(null);
    try {
      const amountCents = Math.round(parseFloat(payAmount || '0') * 100);
      if (!payDocId || amountCents <= 0) {
        setError('Document and amount are required');
        return;
      }
      await apiFetch('/api/finance/payments', {
        method: 'POST',
        body: JSON.stringify({
          documentId: Number(payDocId),
          amountCents,
          paidOn: payDate,
          method: payMethod,
          reference: payRef.trim() || null,
        }),
      });
      setSuccess('Payment recorded.');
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

  const visibleDocs = docTypeFilter === 'all' ? documents : documents.filter((d) => d.docType === docTypeFilter);
  const openInvoices = documents.filter((d) => d.docType === 'invoice' && !['paid', 'void'].includes(d.status));

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!hideTabs && (
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">Finance</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Expenses, clients, quotes, orders, invoices & payments
            </p>
          </div>
        )}
        <div className={cn('flex items-center gap-2', hideTabs && 'ml-auto')}>
          <Select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className="w-40">
            <option value="all">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.title}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void load()}>
            <RefreshCw className={cn('h-3.5 w-3.5', busy && 'animate-spin')} />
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

      {!hideTabs && summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <div className="text-xs text-slate-500">Open invoices</div>
            <div className="text-lg font-semibold tabular-nums">
              {formatMoney((summary as any).openInvoicesCents ?? (summary as any).totalPendingCents ?? 0)}
            </div>
          </div>
          <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <div className="text-xs text-slate-500">Pending expenses</div>
            <div className="text-lg font-semibold tabular-nums">
              {formatMoney((summary as any).pendingExpensesCents ?? (summary as any).totalPendingCents ?? 0)}
            </div>
          </div>
          <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <div className="text-xs text-slate-500">Approved expenses</div>
            <div className="text-lg font-semibold tabular-nums">
              {formatMoney((summary as any).approvedExpensesCents ?? (summary as any).totalApprovedCents ?? 0)}
            </div>
          </div>
          <div className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <div className="text-xs text-slate-500">Committed</div>
            <div className="text-lg font-semibold tabular-nums">
              {formatMoney((summary as any).totalCommittedCents ?? 0)}
            </div>
          </div>
        </div>
      )}

      {!hideTabs && (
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
      )}

      {tab === 'documents' && (
        <div className="flex flex-wrap gap-1">
          {(['all', 'quote', 'order', 'invoice'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setDocTypeFilter(t);
                if (t !== 'all') setDocType(t);
              }}
              className={cn(
                'px-2.5 py-1 rounded-full text-[11px] font-medium border transition',
                docTypeFilter === t
                  ? 'bg-emerald-800 text-white border-emerald-800'
                  : 'bg-white dark:bg-slate-900 border-stone-200 dark:border-slate-700 text-slate-600',
              )}
            >
              {t === 'all' ? 'All docs' : t.charAt(0).toUpperCase() + t.slice(1) + 's'}
            </button>
          ))}
        </div>
      )}

      {tab === 'expenses' && (
        <>
          <section className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            <h2 className="font-medium text-slate-900 dark:text-slate-100">New expense</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Select value={expCategory} onChange={(e) => setExpCategory(e.target.value)}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
              <Input type="number" step="0.01" placeholder="Amount" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} />
              <Input placeholder="Description" value={expDesc} onChange={(e) => setExpDesc(e.target.value)} className="md:col-span-2" />
              <Input type="date" value={expDate} onChange={(e) => setExpDate(e.target.value)} />
              <Select value={expProjectId} onChange={(e) => setExpProjectId(e.target.value)}>
                <option value="">Select project</option>
                {projects.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.title}
                  </option>
                ))}
              </Select>
            </div>
            <Button disabled={busy} onClick={() => void handleCreateExpense()}>
              <Plus className="h-3.5 w-3.5" /> Submit expense
            </Button>
          </section>

          <section className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-stone-100 dark:border-slate-800 font-medium text-sm">
              Expenses ({expenses.length})
            </div>
            <div className="divide-y divide-stone-100 dark:divide-slate-800">
              {expenses.length === 0 && <div className="p-4 text-sm text-slate-500">No expenses yet.</div>}
              {expenses.map((ex) => (
                <div key={ex.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{ex.title || ex.description}</div>
                    <div className="text-xs text-slate-500">
                      {ex.category} · {formatShortDate(ex.incurredOn)} · {STATUS_LABEL[ex.status] ?? ex.status}
                      {ex.projectTitle ? ` · ${ex.projectTitle}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold tabular-nums">{formatMoney(ex.amountCents)}</span>
                    {ex.status === 'pending' && (currentUser.role === 'admin' || currentUser.role === 'manager') && (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => void handleApproveExpense(ex.id)}>
                          <Check className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => void handleRejectExpense(ex.id)}>
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => void handleDeleteExpense(ex.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {tab === 'clients' && (
        <>
          <section className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            <h2 className="font-medium">New client</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Input placeholder="Name *" value={clientName} onChange={(e) => setClientName(e.target.value)} />
              <Input placeholder="Company" value={clientCompany} onChange={(e) => setClientCompany(e.target.value)} />
              <Input placeholder="Email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} />
              <Input placeholder="Phone" value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} />
            </div>
            <Button disabled={busy} onClick={() => void handleCreateClient()}>
              <Users className="h-3.5 w-3.5" /> Add client
            </Button>
          </section>
          <section className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b font-medium text-sm">Clients ({clients.length})</div>
            <div className="divide-y divide-stone-100 dark:divide-slate-800">
              {clients.length === 0 && <div className="p-4 text-sm text-slate-500">No clients yet.</div>}
              {clients.map((c) => (
                <div key={c.id} className="px-4 py-3">
                  <div className="text-sm font-medium">{c.name}</div>
                  <div className="text-xs text-slate-500">
                    {[c.company, c.email, c.phone].filter(Boolean).join(' · ') || '—'}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {tab === 'documents' && (
        <>
          <section className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            <h2 className="font-medium">New {docType}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Select value={docType} onChange={(e) => setDocType(e.target.value as any)}>
                <option value="quote">Quote</option>
                <option value="order">Order</option>
                <option value="invoice">Invoice</option>
              </Select>
              <Select value={docClientId} onChange={(e) => setDocClientId(e.target.value)}>
                <option value="">Select client *</option>
                {clients.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Select value={docProjectId} onChange={(e) => setDocProjectId(e.target.value)}>
                <option value="">No project</option>
                {projects.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.title}
                  </option>
                ))}
              </Select>
              <Input type="date" value={docIssueDate} onChange={(e) => setDocIssueDate(e.target.value)} />
              <Input type="date" value={docDueDate} onChange={(e) => setDocDueDate(e.target.value)} placeholder="Due date" />
              <Input placeholder="Notes" value={docNotes} onChange={(e) => setDocNotes(e.target.value)} className="md:col-span-2" />
            </div>
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500">Line items</p>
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
                    min={0}
                    value={li.quantity}
                    onChange={(e) => {
                      const next = [...lineItems];
                      next[idx] = { ...next[idx], quantity: Number(e.target.value) || 0 };
                      setLineItems(next);
                    }}
                  />
                  <Input
                    className="col-span-3"
                    type="number"
                    step="0.01"
                    placeholder="Unit price"
                    value={li.unitPriceCents ? (li.unitPriceCents / 100).toString() : ''}
                    onChange={(e) => {
                      const next = [...lineItems];
                      next[idx] = {
                        ...next[idx],
                        unitPriceCents: Math.round(parseFloat(e.target.value || '0') * 100),
                      };
                      setLineItems(next);
                    }}
                  />
                  <button
                    type="button"
                    className="col-span-1 text-slate-400"
                    onClick={() => setLineItems(lineItems.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setLineItems([...lineItems, { description: '', quantity: 1, unitPriceCents: 0 }])}
              >
                <Plus className="h-3.5 w-3.5" /> Line
              </Button>
            </div>
            <Button disabled={busy} onClick={() => void handleCreateDocument()}>
              <FileText className="h-3.5 w-3.5" /> Create {docType}
            </Button>
          </section>

          <section className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b font-medium text-sm">Documents ({visibleDocs.length})</div>
            <div className="divide-y divide-stone-100 dark:divide-slate-800">
              {visibleDocs.length === 0 && <div className="p-4 text-sm text-slate-500">No documents yet.</div>}
              {visibleDocs.map((doc) => (
                <div key={doc.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium">
                      {doc.docNumber} · {doc.docType}
                    </div>
                    <div className="text-xs text-slate-500">
                      {doc.clientName || 'Client'} · {STATUS_LABEL[doc.status] ?? doc.status}
                      {doc.issueDate ? ` · ${formatShortDate(doc.issueDate)}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold tabular-nums">{formatMoney(doc.totalCents, doc.currency)}</span>
                    {doc.docType === 'quote' && (
                      <Button size="sm" variant="secondary" onClick={() => void handleConvert(doc.id, 'order')}>
                        → Order
                      </Button>
                    )}
                    {(doc.docType === 'quote' || doc.docType === 'order') && (
                      <Button size="sm" variant="secondary" onClick={() => void handleConvert(doc.id, 'invoice')}>
                        → Invoice
                      </Button>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => void handleDownloadPdf(doc.id, doc.docNumber)}>
                      <Download className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => void handleDeleteDocument(doc.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {tab === 'payments' && (
        <>
          <section className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            <h2 className="font-medium">Record payment</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Select value={payDocId} onChange={(e) => setPayDocId(e.target.value)}>
                <option value="">Open invoice *</option>
                {openInvoices.map((d) => (
                  <option key={d.id} value={String(d.id)}>
                    {d.docNumber} — {formatMoney(d.totalCents - (d.amountPaidCents || 0), d.currency)} due
                  </option>
                ))}
              </Select>
              <Input type="number" step="0.01" placeholder="Amount" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
              <Input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
              <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                <option value="bank">Bank transfer</option>
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="mobile">Mobile money</option>
              </Select>
              <Input placeholder="Reference" value={payRef} onChange={(e) => setPayRef(e.target.value)} className="md:col-span-2" />
            </div>
            <Button disabled={busy} onClick={() => void handleRecordPayment()}>
              <Banknote className="h-3.5 w-3.5" /> Record payment
            </Button>
          </section>
          <section className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b font-medium text-sm">Payments ({payments.length})</div>
            <div className="divide-y">
              {payments.length === 0 && <div className="p-4 text-sm text-slate-500">No payments yet.</div>}
              {payments.map((p) => (
                <div key={p.id} className="px-4 py-3 flex justify-between gap-2 text-sm">
                  <div>
                    <div className="font-medium">{p.docNumber || `Doc #${p.documentId}`}</div>
                    <div className="text-xs text-slate-500">
                      {formatShortDate(p.paidOn)} · {p.method || '—'} {p.reference ? `· ${p.reference}` : ''}
                    </div>
                  </div>
                  <span className="font-semibold tabular-nums">{formatMoney(p.amountCents)}</span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {tab === 'aging' && (
        <section className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <h2 className="font-medium mb-3 flex items-center gap-2">
            <Wallet className="h-4 w-4" /> Receivables aging
          </h2>
          {aging.length === 0 ? (
            <p className="text-sm text-slate-500">No outstanding balances.</p>
          ) : (
            <div className="space-y-2">
              {aging.map((row) => (
                <div key={row.bucket} className="flex justify-between text-sm rounded-xl border border-stone-100 dark:border-slate-800 px-3 py-2.5">
                  <span>
                    {row.bucket}
                    {row.count ? ` (${row.count})` : ''}
                  </span>
                  <span className="font-semibold tabular-nums">{formatMoney(row.totalCents)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </motion.div>
  );
}
