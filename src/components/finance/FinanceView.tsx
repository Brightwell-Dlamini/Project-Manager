import type { Profile, Project } from '../../types/domain';
import { FinanceViewBody } from './FinanceViewBody';

type FinanceTab = 'expenses' | 'clients' | 'documents' | 'payments' | 'aging';

/**
 * Finance desk with portal-mode support (hideTabs / initial filters).
 */
export function FinanceView(props: {
  currentUser: Profile;
  projects: Project[];
  hideTabs?: boolean;
  initialTab?: FinanceTab;
  initialDocType?: 'all' | 'quote' | 'order' | 'invoice';
  sectionKey?: string;
}) {
  return <FinanceViewBody {...props} />;
}
