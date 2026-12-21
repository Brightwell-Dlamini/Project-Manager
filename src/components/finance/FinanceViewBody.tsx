import React from 'react';
import type { Profile, Project } from '../../types/domain';

/** Temporary stub while full body is restored — avoids circular import crash. */
export function FinanceViewBody({
  currentUser,
  projects,
}: {
  currentUser: Profile;
  projects: Project[];
  hideTabs?: boolean;
  initialTab?: string;
  initialDocType?: string;
  sectionKey?: string;
}) {
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 p-6 text-sm text-amber-900 dark:text-amber-100">
      <p className="font-medium">Finance module is updating.</p>
      <p className="mt-2 text-xs opacity-80">
        Signed in as {currentUser.email}. {projects.length} projects available. Refresh in a moment.
      </p>
    </div>
  );
}
