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
  /** Finance client org for client-role contacts. Null for staff. */
  clientId: number | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Invitation {
  id: number;
  email: string;
  role: UserRole;
  department: string;
  clientId: number | null;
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

/** Lightweight finance client summary attached to a project. */
export interface ProjectPrimaryClient {
  id: number;
  name: string;
  company: string | null;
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
  /** Finance client this project is primarily delivered for / billed to. */
  primaryClientId?: number | null;
  primaryClient?: ProjectPrimaryClient | null;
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
  startDate: string | null;
  blockedByTaskId: number | null;
  isBlocked: boolean;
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
  myFocus: TaskItem[];
  recentActivity: ActivityLog[];
}

export interface ExecutiveBrief {
  summary: string;
  risks: string[];
  recommendations: string[];
  generatedAt: string;
}

export interface AIPlannedTask {
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string | null;
  tags?: string[];
  isMilestone?: boolean;
  subtasks?: string[];
}

export interface AIProjectPlan {
  goal: string;
  tasks: AIPlannedTask[];
  notes?: string;
}

export interface AITaskBreakdown {
  improvedDescription: string;
  subtasks: string[];
  priorityAdvice?: string;
}

export interface MyFocusPlan {
  focusItems: Array<{ taskId: number; title: string; reason: string }>;
  summary: string;
}

export type RealtimeEvent =
  | { type: 'task:created'; projectId: number; task: TaskItem }
  | { type: 'task:updated'; projectId: number; task: TaskItem }
  | { type: 'task:deleted'; projectId: number; taskId: number }
  | { type: 'subtask:changed'; projectId: number; taskId: number; subtasks: Subtask[] }
  | { type: 'comment:changed'; projectId: number; taskId: number; comments: TaskComment[] }
  | { type: 'attachment:changed'; projectId: number; taskId: number; attachments: TaskAttachment[] }
  | { type: 'project_updated'; projectId: number };

export type FinanceExpenseStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'paid';

export interface FinanceExpense {
  id: number;
  projectId: number;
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
  createdAt: string;
  updatedAt: string;
}

export interface FinanceSummary {
  totalExpensesCents: number;
  pendingCents: number;
  approvedCents: number;
  paidCents: number;
}

/** Staff-authored project status update (visible to clients when published). */
export interface ProjectUpdate {
  id: number;
  projectId: number;
  authorId: number;
  title: string;
  body: string;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
  author?: Profile | null;
}

export type ProjectRiskSeverity = 'low' | 'medium' | 'high' | 'critical';
export type ProjectRiskStatus = 'open' | 'mitigating' | 'closed';

export interface ProjectRisk {
  id: number;
  projectId: number;
  title: string;
  description: string | null;
  severity: ProjectRiskSeverity;
  status: ProjectRiskStatus;
  ownerId: number | null;
  createdById: number;
  createdAt: string;
  updatedAt: string;
  owner?: Profile | null;
}

export interface ProjectDecision {
  id: number;
  projectId: number;
  title: string;
  body: string;
  decidedOn: string;
  decidedById: number;
  createdAt: string;
  decidedBy?: Profile | null;
}

export interface ProjectDocument {
  id: number;
  projectId: number;
  title: string;
  description: string | null;
  fileName: string;
  storageName: string;
  fileSize: number;
  mimeType: string;
  clientShare: boolean;
  uploadedById: number;
  createdAt: string;
  uploader?: Profile | null;
}

export interface TaskWatcher {
  id: number;
  taskId: number;
  userId: number;
  createdAt: string;
  user?: Profile | null;
}

/** Project commercial snapshot: budget vs spend vs billed. */
export interface ProjectFinanceStrip {
  projectId: number;
  budgetAmountCents: number | null;
  expenseTotalCents: number;
  invoicedTotalCents: number;
  paidTotalCents: number;
  outstandingCents: number;
  currency: string;
}

export interface ProjectDeliverySummary {
  projectId: number;
  totalTasks: number;
  doneTasks: number;
  openTasks: number;
  overdueTasks: number;
  blockedTasks: number;
  milestoneTotal: number;
  milestoneDone: number;
  completionRate: number;
  openRisks: number;
  criticalRisks: number;
}
