import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', ['admin', 'manager', 'member', 'client']);
export const projectStatusEnum = pgEnum('project_status', ['active', 'on_hold', 'completed']);
export const taskPriorityEnum = pgEnum('task_priority', ['low', 'medium', 'high', 'urgent']);
export const taskStatusEnum = pgEnum('task_status', [
  'backlog',
  'todo',
  'in_progress',
  'review',
  'done',
]);
export const financeExpenseStatusEnum = pgEnum('finance_expense_status', [
  'draft',
  'pending',
  'approved',
  'rejected',
  'paid',
]);
export const financeDocTypeEnum = pgEnum('finance_doc_type', ['quote', 'order', 'invoice']);
export const financeDocStatusEnum = pgEnum('finance_doc_status', [
  'draft',
  'sent',
  'accepted',
  'declined',
  'invoiced',
  'partial',
  'paid',
  'void',
  'overdue',
]);

export const workspaceSettings = pgTable('workspace_settings', {
  id: serial('id').primaryKey(),
  companyName: text('company_name').notNull().default('Meridian Corp'),
  requireInvite: boolean('require_invite').notNull().default(false),
  allowedDomains: jsonb('allowed_domains').$type<string[]>().notNull().default([]),
  departments: jsonb('departments')
    .$type<string[]>()
    .notNull()
    .default(['IT', 'Product', 'Design', 'Operations', 'Marketing', 'Finance', 'Leadership']),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const profiles = pgTable('profiles', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull().default(''),
  avatarUrl: text('avatar_url'),
  department: text('department').notNull().default('IT'),
  role: userRoleEnum('role').notNull().default('member'),
  /** Finance client org this user belongs to (client-role contacts only). */
  clientId: integer('client_id'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const invitations = pgTable('invitations', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  role: userRoleEnum('role').notNull().default('member'),
  department: text('department').notNull().default('IT'),
  /** When role is client, the finance client org the invitee belongs to. */
  clientId: integer('client_id'),
  invitedById: integer('invited_by_id').references(() => profiles.id, { onDelete: 'set null' }),
  acceptedAt: timestamp('accepted_at'),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projects = pgTable('projects', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description'),
  department: text('department').notNull().default('General'),
  status: projectStatusEnum('status').notNull().default('active'),
  isArchived: boolean('is_archived').notNull().default(false),
  archivedAt: timestamp('archived_at'),
  startDate: text('start_date'),
  endDate: text('end_date'),
  createdById: integer('created_by_id')
    .references(() => profiles.id, { onDelete: 'restrict' })
    .notNull(),
  budgetAmountCents: integer('budget_amount_cents'),
  primaryClientId: integer('primary_client_id').references(() => financeClients.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const projectMembers = pgTable(
  'project_members',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    projectRole: text('project_role').notNull().default('contributor'),
    assignedById: integer('assigned_by_id').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('project_members_project_user_idx').on(table.projectId, table.userId)],
);

export const tasks = pgTable('tasks', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description'),
  status: taskStatusEnum('status').notNull().default('todo'),
  priority: taskPriorityEnum('priority').notNull().default('medium'),
  position: doublePrecision('position').notNull().default(1000),
  assigneeId: integer('assignee_id').references(() => profiles.id, { onDelete: 'set null' }),
  reporterId: integer('reporter_id')
    .references(() => profiles.id, { onDelete: 'restrict' })
    .notNull(),
  dueDate: text('due_date'),
  startDate: text('start_date'),
  blockedByTaskId: integer('blocked_by_task_id'),
  isBlocked: boolean('is_blocked').notNull().default(false),
  tags: jsonb('tags').$type<string[]>().notNull().default([]),
  clientVisible: boolean('client_visible').notNull().default(true),
  isMilestone: boolean('is_milestone').notNull().default(false),
  completedAt: timestamp('completed_at'),
  deletedAt: timestamp('deleted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const subtasks = pgTable('subtasks', {
  id: serial('id').primaryKey(),
  taskId: integer('task_id')
    .references(() => tasks.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  isCompleted: boolean('is_completed').notNull().default(false),
  position: integer('position').notNull().default(0),
  assigneeId: integer('assignee_id').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const taskAttachments = pgTable('task_attachments', {
  id: serial('id').primaryKey(),
  taskId: integer('task_id')
    .references(() => tasks.id, { onDelete: 'cascade' })
    .notNull(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  uploadedById: integer('uploaded_by_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  fileName: text('file_name').notNull(),
  storageName: text('storage_name').notNull().unique(),
  fileSize: integer('file_size').notNull(),
  mimeType: text('mime_type').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const taskComments = pgTable('task_comments', {
  id: serial('id').primaryKey(),
  taskId: integer('task_id')
    .references(() => tasks.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull(),
  body: text('body').notNull(),
  mentionedUserIds: jsonb('mentioned_user_ids').$type<number[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  taskId: integer('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
  actorId: integer('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  changes: jsonb('changes').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const financeExpenses = pgTable('finance_expenses', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description'),
  amountCents: integer('amount_cents').notNull(),
  currency: text('currency').notNull().default('SZL'),
  category: text('category').notNull().default('Other'),
  status: financeExpenseStatusEnum('status').notNull().default('pending'),
  incurredOn: text('incurred_on').notNull(),
  createdById: integer('created_by_id')
    .references(() => profiles.id, { onDelete: 'restrict' })
    .notNull(),
  approvedById: integer('approved_by_id').references(() => profiles.id, { onDelete: 'set null' }),
  approvedAt: timestamp('approved_at'),
  deletedAt: timestamp('deleted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const financeClients = pgTable('finance_clients', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email'),
  phone: text('phone'),
  company: text('company'),
  billingAddress: text('billing_address'),
  notes: text('notes'),
  createdById: integer('created_by_id').references(() => profiles.id, { onDelete: 'set null' }),
  deletedAt: timestamp('deleted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const financeDocuments = pgTable(
  'finance_documents',
  {
    id: serial('id').primaryKey(),
    docType: financeDocTypeEnum('doc_type').notNull().default('invoice'),
    docNumber: text('doc_number').notNull(),
    clientId: integer('client_id')
      .references(() => financeClients.id, { onDelete: 'restrict' })
      .notNull(),
    projectId: integer('project_id').references(() => projects.id, { onDelete: 'set null' }),
    status: financeDocStatusEnum('status').notNull().default('draft'),
    issueDate: text('issue_date').notNull(),
    dueDate: text('due_date'),
    currency: text('currency').notNull().default('SZL'),
    taxRateBps: integer('tax_rate_bps').notNull().default(0),
    notes: text('notes'),
    terms: text('terms'),
    subtotalCents: integer('subtotal_cents').notNull().default(0),
    taxCents: integer('tax_cents').notNull().default(0),
    totalCents: integer('total_cents').notNull().default(0),
    amountPaidCents: integer('amount_paid_cents').notNull().default(0),
    sourceDocumentId: integer('source_document_id'),
    createdById: integer('created_by_id').references(() => profiles.id, { onDelete: 'set null' }),
    deletedAt: timestamp('deleted_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('finance_documents_type_number_idx').on(table.docType, table.docNumber)],
);

export const financeLineItems = pgTable('finance_line_items', {
  id: serial('id').primaryKey(),
  documentId: integer('document_id')
    .references(() => financeDocuments.id, { onDelete: 'cascade' })
    .notNull(),
  position: integer('position').notNull().default(0),
  description: text('description').notNull(),
  quantity: numeric('quantity', { precision: 12, scale: 4 }).notNull().default('1'),
  unitPriceCents: integer('unit_price_cents').notNull().default(0),
  amountCents: integer('amount_cents').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const financePayments = pgTable('finance_payments', {
  id: serial('id').primaryKey(),
  documentId: integer('document_id')
    .references(() => financeDocuments.id, { onDelete: 'cascade' })
    .notNull(),
  amountCents: integer('amount_cents').notNull(),
  currency: text('currency').notNull().default('SZL'),
  paidOn: text('paid_on').notNull(),
  method: text('method').notNull().default('bank'),
  reference: text('reference'),
  notes: text('notes'),
  recordedById: integer('recorded_by_id').references(() => profiles.id, { onDelete: 'set null' }),
  deletedAt: timestamp('deleted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projectUpdates = pgTable('project_updates', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id').references(() => projects.id, { onDelete: 'cascade' }).notNull(),
  authorId: integer('author_id').references(() => profiles.id, { onDelete: 'cascade' }).notNull(),
  title: text('title').notNull(),
  body: text('body').notNull().default(''),
  isPublished: boolean('is_published').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const projectRisks = pgTable('project_risks', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id').references(() => projects.id, { onDelete: 'cascade' }).notNull(),
  title: text('title').notNull(),
  description: text('description'),
  severity: text('severity').notNull().default('medium'),
  status: text('status').notNull().default('open'),
  ownerId: integer('owner_id').references(() => profiles.id, { onDelete: 'set null' }),
  createdById: integer('created_by_id').references(() => profiles.id, { onDelete: 'restrict' }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const projectDecisions = pgTable('project_decisions', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id').references(() => projects.id, { onDelete: 'cascade' }).notNull(),
  title: text('title').notNull(),
  body: text('body').notNull().default(''),
  decidedOn: text('decided_on').notNull(),
  decidedById: integer('decided_by_id').references(() => profiles.id, { onDelete: 'restrict' }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projectDocuments = pgTable('project_documents', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id').references(() => projects.id, { onDelete: 'cascade' }).notNull(),
  title: text('title').notNull(),
  description: text('description'),
  fileName: text('file_name').notNull(),
  storageName: text('storage_name').notNull().unique(),
  fileSize: integer('file_size').notNull().default(0),
  mimeType: text('mime_type').notNull().default('application/octet-stream'),
  clientShare: boolean('client_share').notNull().default(false),
  uploadedById: integer('uploaded_by_id').references(() => profiles.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const taskWatchers = pgTable('task_watchers', {
  id: serial('id').primaryKey(),
  taskId: integer('task_id').references(() => tasks.id, { onDelete: 'cascade' }).notNull(),
  userId: integer('user_id').references(() => profiles.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiPlanBaselines = pgTable('ai_plan_baselines', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id').references(() => projects.id, { onDelete: 'cascade' }).notNull(),
  createdById: integer('created_by_id').references(() => profiles.id, { onDelete: 'restrict' }).notNull(),
  goal: text('goal'),
  planJson: jsonb('plan_json').$type<Record<string, unknown>>().notNull().default({}),
  accepted: boolean('accepted').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const profilesRelations = relations(profiles, ({ one, many }) => ({
  clientOrg: one(financeClients, {
    fields: [profiles.clientId],
    references: [financeClients.id],
  }),
  createdProjects: many(projects),
  projectMemberships: many(projectMembers),
  assignedTasks: many(tasks, { relationName: 'taskAssignee' }),
  reportedTasks: many(tasks, { relationName: 'taskReporter' }),
  comments: many(taskComments),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  creator: one(profiles, {
    fields: [projects.createdById],
    references: [profiles.id],
  }),
  primaryClient: one(financeClients, {
    fields: [projects.primaryClientId],
    references: [financeClients.id],
  }),
  members: many(projectMembers),
  tasks: many(tasks),
  activityLogs: many(activityLogs),
}));

export const projectMembersRelations = relations(projectMembers, ({ one }) => ({
  project: one(projects, {
    fields: [projectMembers.projectId],
    references: [projects.id],
  }),
  user: one(profiles, {
    fields: [projectMembers.userId],
    references: [profiles.id],
  }),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  project: one(projects, {
    fields: [tasks.projectId],
    references: [projects.id],
  }),
  assignee: one(profiles, {
    fields: [tasks.assigneeId],
    references: [profiles.id],
    relationName: 'taskAssignee',
  }),
  reporter: one(profiles, {
    fields: [tasks.reporterId],
    references: [profiles.id],
    relationName: 'taskReporter',
  }),
  subtasks: many(subtasks),
  attachments: many(taskAttachments),
  comments: many(taskComments),
  activityLogs: many(activityLogs),
}));

export const subtasksRelations = relations(subtasks, ({ one }) => ({
  task: one(tasks, {
    fields: [subtasks.taskId],
    references: [tasks.id],
  }),
  assignee: one(profiles, {
    fields: [subtasks.assigneeId],
    references: [profiles.id],
  }),
}));

export const taskAttachmentsRelations = relations(taskAttachments, ({ one }) => ({
  task: one(tasks, {
    fields: [taskAttachments.taskId],
    references: [tasks.id],
  }),
  uploader: one(profiles, {
    fields: [taskAttachments.uploadedById],
    references: [profiles.id],
  }),
}));

export const taskCommentsRelations = relations(taskComments, ({ one }) => ({
  task: one(tasks, {
    fields: [taskComments.taskId],
    references: [tasks.id],
  }),
  author: one(profiles, {
    fields: [taskComments.authorId],
    references: [profiles.id],
  }),
}));

export const activityLogsRelations = relations(activityLogs, ({ one }) => ({
  project: one(projects, {
    fields: [activityLogs.projectId],
    references: [projects.id],
  }),
  task: one(tasks, {
    fields: [activityLogs.taskId],
    references: [tasks.id],
  }),
  actor: one(profiles, {
    fields: [activityLogs.actorId],
    references: [profiles.id],
  }),
}));

export const financeClientsRelations = relations(financeClients, ({ many }) => ({
  documents: many(financeDocuments),
  projects: many(projects),
  contacts: many(profiles),
}));

export const financeDocumentsRelations = relations(financeDocuments, ({ one, many }) => ({
  client: one(financeClients, {
    fields: [financeDocuments.clientId],
    references: [financeClients.id],
  }),
  project: one(projects, {
    fields: [financeDocuments.projectId],
    references: [projects.id],
  }),
  lineItems: many(financeLineItems),
  payments: many(financePayments),
}));

export const financeLineItemsRelations = relations(financeLineItems, ({ one }) => ({
  document: one(financeDocuments, {
    fields: [financeLineItems.documentId],
    references: [financeDocuments.id],
  }),
}));

export const financePaymentsRelations = relations(financePayments, ({ one }) => ({
  document: one(financeDocuments, {
    fields: [financePayments.documentId],
    references: [financeDocuments.id],
  }),
}));
