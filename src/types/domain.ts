export type UserRole = 'admin' | 'manager' | 'member' | 'client';
export type ProjectStatus = 'active' | 'on_hold' | 'completed';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'backlog' | 'todo' | 'in_progress' | 'review' | 'done';

export interface Profile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  department: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Invitation {
  id: number;
  email: string;
  role: UserRole;
  department: string;
  invitedById: number | null;
  acceptedAt: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface WorkspaceSettings {
  id: number;
  companyName: string;
  requireInvite: boolean;
  allowedDomains: string[];
  departments?: string[];
  updatedAt: string;
}

export interface ProjectMember {
  id: number;
  projectId: number;
  userId: number;
  projectRole: 'lead' | 'contributor' | 'viewer' | 'client';
  assignedById: number | null;
  createdAt: string;
  user?: Profile;
}

export interface Project {
  id: number;
  title: string;
  description: string | null;
  department: string;
  status: ProjectStatus;
  isArchived: boolean;
  archivedAt: string | null;
  startDate: string | null;
  endDate: string | null;
  createdById: number;
  budgetAmountCents?: number | null;
  createdAt: string;
  updatedAt: string;
  members?: ProjectMember[];
  taskStats?: {
    total: number;
    done: number;
    overdue: number;
  };
}

export interface Subtask {
  id: number;
  taskId: number;
  title: string;
  isCompleted: boolean;
  position: number;
  assigneeId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskAttachment {
  id: number;
  taskId: number;
  projectId: number;
  uploadedById: number;
  fileName: string;
  storageName: string;
  fileSize: number;
  mimeType: string;
  createdAt: string;
  uploader?: Profile;
}

export interface TaskComment {
  id: number;
  taskId: number;
  authorId: number;
  body: string;
  mentionedUserIds: number[];
  createdAt: string;
  updatedAt: string;
  author?: Profile;
}

export interface ActivityLog {
  id: number;
  projectId: number;
  taskId: number | null;
  actorId: number | null;
  action: string;
  changes: Record<string, unknown>;
  createdAt: string;
  actor?: Profile | null;
  taskTitle?: string | null;
}

export interface TaskItem {
  id: number;
  projectId: number;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  position: number;
  assigneeId: number | null;
  reporterId: number;
  dueDate: string | null;
  tags: string[];
  /** When false, clients linked to the project cannot see this task. */
  clientVisible: boolean;
  isMilestone: boolean;
  completedAt: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  assignee?: Profile | null;
  reporter?: Profile | null;
  projectTitle?: string;
  subtaskCount?: number;
  completedSubtaskCount?: number;
  commentCount?: number;
  attachmentCount?: number;
}

export interface DashboardSummary {
  metrics: {
    activeProjects: number;
    totalTasks: number;
    openTasks: number;
    overdueTasks: number;
    completedTasks: number;
    completionRate: number;
  };
  pipelineCounts: Record<TaskStatus, number>;
  projectHealth: Array<{
    id: number;
    title: string;
    department: string;
    status: ProjectStatus;
    endDate: string | null;
    totalTasks: number;
    doneTasks: number;
    overdueTasks: number;
    completionRate: number;
    health: 'on_track' | 'at_risk' | 'delayed';
  }>;
  workload: Array<{
    userId: number;
    fullName: string;
    email: string;
    department: string;
    avatarUrl: string | null;
    openTasks: number;
    urgentOrHigh: number;
    overdueTasks: number;
    doneTasks: number;
  }>;
  recentActivity: ActivityLog[];
  upcomingMilestones: TaskItem[];
}

export interface ExecutiveBrief {
  headline: string;
  priorities: string[];
  risks: string[];
  workloadRecommendation: string;
  generatedAt: string;
}

export interface AIPlannedTask {
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueOffsetDays: number;
  isMilestone: boolean;
  tags: string[];
  subtasks: string[];
}

export interface AIProjectPlan {
  rationale: string;
  suggestedTasks: AIPlannedTask[];
}

export interface AITaskBreakdown {
  improvedDescription: string;
  subtasks: string[];
  priorityAdvice: string;
}

export interface MyFocusPlan {
  summary: string;
  focusSequence: Array<{
    taskId: number;
    title: string;
    reason: string;
  }>;
  watchout: string;
}

export type RealtimeEvent =
  | { type: 'task:created'; projectId: number; task: TaskItem }
  | { type: 'task:updated'; projectId: number; task: TaskItem }
  | { type: 'task:deleted'; projectId: number; taskId: number }
  | { type: 'subtask:changed'; projectId: number; taskId: number; subtasks: Subtask[] }
  | { type: 'comment:created'; projectId: number; taskId: number; comment: TaskComment }
  | { type: 'comment:deleted'; projectId: number; taskId: number; commentId: number }
  | { type: 'attachment:changed'; projectId: number; taskId: number }
  | { type: 'activity:created'; projectId: number; activity: ActivityLog }
  | { type: 'project:updated'; projectId: number };

export type FinanceExpenseStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'paid';

export interface FinanceExpense {
  id: number;
  projectId: number | null;
  title: string;
  description: string | null;
  amountCents: number;
  currency: string;
  category: string;
  status: FinanceExpenseStatus;
  incurredOn: string;
  createdById: number;
  approvedById: number | null;
  approvedAt: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  projectTitle?: string | null;
  creatorName?: string | null;
  creatorEmail?: string | null;
}

export interface FinanceSummary {
  currency: string;
  totalBudgetCents: number;
  totalPendingCents: number;
  totalApprovedCents: number;
  totalPaidCents: number;
  totalCommittedCents: number;
  remainingBudgetCents: number;
  byProject: Array<{
    projectId: number;
    title: string;
    budgetCents: number;
    spentCents: number;
    pendingCents: number;
  }>;
  recentExpenses: FinanceExpense[];
}
