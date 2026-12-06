import type { Profile, Project } from '../../types/domain';

/**
 * Temporary shell — full Finance UI restore in progress (batched push).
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
        Finance — restore in progress
      </h1>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Full FinanceView is being restored via batched push. PDF endpoint is already live.
      </p>
      <p className="text-xs text-slate-500">
        Signed in as {currentUser.email} · {projects.length} projects
      </p>
    </div>
  );
}
