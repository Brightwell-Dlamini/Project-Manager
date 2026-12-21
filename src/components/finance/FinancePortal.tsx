import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  FileText,
  FileSignature,
  Receipt,
  Users,
  Wallet,
  Clock,
  Shield,
} from 'lucide-react';
import type { Profile, Project } from '../../types/domain';
import { FinanceDashboard } from './FinanceDashboard';
import { FinanceView } from './FinanceView';
import { cn } from '../../lib/utils';

type PortalTab =
  | 'dashboard'
  | 'quotes'
  | 'orders'
  | 'invoices'
  | 'expenses'
  | 'clients'
  | 'payments'
  | 'aging';

const TABS: { id: PortalTab; label: string; icon: React.ReactNode }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-3.5 w-3.5" /> },
  { id: 'quotes', label: 'Quotes', icon: <FileSignature className="h-3.5 w-3.5" /> },
  { id: 'orders', label: 'Orders', icon: <FileText className="h-3.5 w-3.5" /> },
  { id: 'invoices', label: 'Invoices', icon: <Receipt className="h-3.5 w-3.5" /> },
  { id: 'expenses', label: 'Expenses', icon: <Wallet className="h-3.5 w-3.5" /> },
  { id: 'clients', label: 'Clients', icon: <Users className="h-3.5 w-3.5" /> },
  { id: 'payments', label: 'Payments', icon: <BanknoteIcon /> },
  { id: 'aging', label: 'Aging', icon: <Clock className="h-3.5 w-3.5" /> },
];

function BanknoteIcon() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  );
}

function canAccessFinance(profile: Profile): boolean {
  if (profile.role === 'admin' || profile.role === 'manager') return true;
  if (profile.role === 'client') return false;
  return (profile.department || '').trim().toLowerCase() === 'finance';
}

function canApproveFinance(profile: Profile): boolean {
  return profile.role === 'admin' || profile.role === 'manager';
}

/**
 * Commercial finance desk — Umhlaba-inspired portal adapted to SM3 project model.
 * Rent-roll / proptech banking intentionally omitted.
 */
export function FinancePortal({
  currentUser,
  projects,
}: {
  currentUser: Profile;
  projects: Project[];
}) {
  const [tab, setTab] = useState<PortalTab>('dashboard');
  const allowed = canAccessFinance(currentUser);
  const approver = canApproveFinance(currentUser);

  const section = useMemo(() => {
    if (tab === 'dashboard') return null;
    if (tab === 'quotes' || tab === 'orders' || tab === 'invoices') {
      return {
        financeTab: 'documents' as const,
        docType: tab === 'quotes' ? 'quote' : tab === 'orders' ? 'order' : 'invoice',
      };
    }
    return {
      financeTab: tab as 'expenses' | 'clients' | 'payments' | 'aging',
      docType: 'all' as const,
    };
  }, [tab]);

  if (!allowed) {
    return (
      <div className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#11161F] p-8 text-center max-w-lg mx-auto">
        <Shield className="h-8 w-8 mx-auto text-slate-400 mb-3" />
        <h2 className="font-display text-lg font-semibold">Finance access restricted</h2>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
          This module is limited to administrators, managers, and Finance department members.
          External clients never see commercial documents here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900 text-white p-5 shadow-lg">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-100/90">
              Commercial finance desk
            </div>
            <h2 className="font-display text-xl font-semibold mt-1">
              Quotes → Orders → Invoices, expenses & collections
            </h2>
            <p className="text-xs text-emerald-100/80 mt-1 max-w-2xl">
              Project-linked commercial documents, client records, payments and aging. Internal staff
              only.
            </p>
          </div>
          <div className="text-[11px] bg-white/10 rounded-xl px-3 py-2 border border-white/15">
            <p className="font-medium">{currentUser.fullName || currentUser.email}</p>
            <p className="text-emerald-100/80 mt-0.5">
              Role: {currentUser.role}
              {approver ? ' · Can approve expenses' : ' · Submit & view'}
            </p>
          </div>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto pb-1 -mx-1 px-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              'shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-medium border transition min-h-[40px]',
              tab === t.id
                ? 'bg-emerald-800 text-white border-emerald-800'
                : 'bg-white dark:bg-slate-900 border-stone-200 dark:border-slate-700 text-slate-700 dark:text-slate-200',
            )}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'dashboard' ? (
        <FinanceDashboard
          currentUser={currentUser}
          projects={projects}
          onOpenTab={(t) => setTab(t as PortalTab)}
        />
      ) : (
        <FinanceView
          currentUser={currentUser}
          projects={projects}
          hideTabs
          initialTab={section!.financeTab}
          initialDocType={section!.docType}
          sectionKey={tab}
        />
      )}
    </div>
  );
}
