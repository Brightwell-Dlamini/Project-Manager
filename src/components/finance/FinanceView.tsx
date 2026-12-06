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

// TEMP thin restore — full UI re-applied next
export function FinanceView({
  currentUser,
  projects,
}: {
  currentUser: Profile;
  projects: Project[];
}) {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const downloadPdf = async (id: number, docNumber: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await apiDownload(`/api/finance/documents/${id}/pdf`, `${docNumber}.pdf`);
      setMsg('PDF downloaded.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'PDF download failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 p-4">
      <h1 className="font-display text-xl font-semibold">Finance</h1>
      <p className="text-sm text-slate-500">
        Full Finance UI is being restored. PDF endpoint is live at{' '}
        <code className="text-xs">GET /api/finance/documents/:id/pdf</code>.
      </p>
      {msg && <p className="text-sm text-emerald-600">{msg}</p>}
      <p className="text-xs text-slate-400">Signed in as {currentUser.email} · {projects.length} projects</p>
      <Button size="sm" disabled={busy} onClick={() => void downloadPdf(0, 'test')} className="hidden">
        <Download className="h-3.5 w-3.5" /> PDF
      </Button>
    </div>
  );
}
