import type { Profile, Project } from '../../types/domain';

/**
 * Temporary shell — full Finance UI was overwritten during PDF work.
 * Restore with:  bash scripts/restore-finance-view.sh
 * Then commit and push the restored file.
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
        Finance — restore required
      </h1>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        The full Finance UI (expenses, clients, invoices, payments, aging) needs a one-command restore
        after a large-file push limit hit during PDF work.
      </p>
      <pre className="text-xs bg-white dark:bg-slate-900 rounded-lg p-3 overflow-x-auto border border-stone-200 dark:border-slate-800">
{`bash scripts/restore-finance-view.sh
git add src/components/finance/FinanceView.tsx
git commit -m "fix(finance): restore FinanceView with PDF download"
git push origin main`}
      </pre>
      <p className="text-xs text-slate-500">
        Signed in as {currentUser.email} · {projects.length} projects · PDF endpoint is already live on the server.
      </p>
    </div>
  );
}
