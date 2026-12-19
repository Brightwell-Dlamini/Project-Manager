/**
 * DB repository entrypoint — re-exports domain modules.
 */
export { getOrInitWorkspaceSettings, updateWorkspaceSettingsRecord } from './repoSettings.ts';
export {
  syncUserProfile,
  listAllProfiles,
  updateProfileRecord,
  listInvitationsRecord,
  createInvitationRecord,
  deleteInvitationRecord,
} from './repoProfiles.ts';
export {
  canUserAccessProject,
  listProjectsForUser,
  getProjectById,
  createProjectRecord,
  updateProjectRecord,
  setProjectMembersRecord,
  deleteProjectRecord,
  getMembershipRole,
} from './repoProjects.ts';
export {
  listTasksForProject,
  listTasksForUser,
  getTaskById,
  createTaskRecord,
  updateTaskRecord,
  deleteTaskRecord,
} from './repoTasks.ts';
export {
  listSubtasksForTask,
  createSubtaskRecord,
  getSubtaskTaskProject,
  updateSubtaskRecord,
  deleteSubtaskRecord,
  listCommentsForTask,
  createCommentRecord,
  deleteCommentRecord,
  listAttachmentsForTask,
  createAttachmentRecord,
  getAttachmentById,
  deleteAttachmentRecord,
  listActivityLogsForTask,
} from './repoDetails.ts';
export { getDashboardSummary } from './repoDashboard.ts';

export {
  listFinanceExpenses,
  getFinanceExpenseById,
  createFinanceExpenseRecord,
  updateFinanceExpenseRecord,
  deleteFinanceExpenseRecord,
  getFinanceSummary,
  updateProjectBudgetRecord,
} from './repoFinance.ts';

export {
  listFinanceClients,
  getFinanceClientById,
  createFinanceClientRecord,
  updateFinanceClientRecord,
  deleteFinanceClientRecord,
  listFinanceDocuments,
  getFinanceDocumentById,
  createFinanceDocumentRecord,
  updateFinanceDocumentRecord,
  deleteFinanceDocumentRecord,
  convertFinanceDocument,
  listFinancePayments,
  createFinancePaymentRecord,
  deleteFinancePaymentRecord,
  getInvoiceAgingSummary,
} from './repoInvoices.ts';

export {
  listProjectUpdates,
  createProjectUpdateRecord,
  listProjectRisks,
  createProjectRiskRecord,
  listProjectDecisions,
  createProjectDecisionRecord,
  listProjectDocuments,
  getProjectFinanceStrip,
  getProjectDeliverySummary,
  tasksToCsv,
} from './repoDelivery.ts';
