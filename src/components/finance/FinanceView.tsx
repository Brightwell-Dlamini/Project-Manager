import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Profile, Project } from '../../types/domain';

// NOTE: Full finance UI is loaded via FinanceViewBody when available.
// This entry keeps the module graph stable for the portal shell.
export { FinanceViewBody as FinanceView } from './FinanceViewBody';

export type FinanceViewProps = {
  currentUser: Profile;
  projects: Project[];
  hideTabs?: boolean;
  initialTab?: 'expenses' | 'clients' | 'documents' | 'payments' | 'aging';
  initialDocType?: 'all' | 'quote' | 'order' | 'invoice';
  sectionKey?: string;
};
