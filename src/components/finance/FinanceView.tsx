import type { Profile, Project } from '../../types/domain';

/**
 * Placeholder in git. The real FinanceView (with PDF download) is restored
 * automatically by `prebuild` → `scripts/restore-finance-view.sh` before every
 * `vite build` (Vercel and local). Source of truth is commit a43b973 + PDF patches.
 *
 * PDF API is live: GET /api/finance/documents/:id/pdf
 */
export function FinanceView({
  currentUser,
  projects,
}: {
  currentUser: Profile;
  projects: Project[];
}) {
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30 p-6 space-y-3">
      <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
        Finance
      </h1>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Full UI (expenses, clients, quotes/orders/invoices, payments, aging + PDF download)
        is restored on every production build via prebuild. If you see this shell, the
        current deployment has not finished building yet or prebuild was skipped.
      </p>
      <p className="text-xs text-slate-500">
        Signed in as {currentUser.email} · {projects.length} projects · PDF endpoint live
      </p>
    </div>
  );
}
