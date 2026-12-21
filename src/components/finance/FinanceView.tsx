import type { Profile, Project } from '../../types/domain';
export { FinanceViewBody as FinanceView } from './FinanceViewBody';

export type FinanceViewProps = {
  currentUser: Profile;
  projects: Project[];
  hideTabs?: boolean;
  initialTab?: 'expenses' | 'clients' | 'documents' | 'payments' | 'aging';
  initialDocType?: 'all' | 'quote' | 'order' | 'invoice';
  sectionKey?: string;
};
