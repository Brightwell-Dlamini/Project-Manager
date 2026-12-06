import { z } from 'zod';

export const userRoleSchema = z.enum(['admin', 'manager', 'member']);
export const projectStatusSchema = z.enum(['active', 'on_hold', 'completed']);
export const taskPrioritySchema = z.enum(['low', 'medium', 'high', 'urgent']);
export const taskStatusSchema = z.enum(['backlog', 'todo', 'in_progress', 'review', 'done']);

export const createProjectSchema = z
  .object({
    title: z.string().trim().min(2, 'Project title must be at least 2 characters').max(120),
    description: z.string().trim().max(4000).optional().nullable(),
    department: z.string().trim().min(1, 'Department is required').max(60),
    status: projectStatusSchema.default('active'),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
    memberIds: z.array(z.number().int().positive()).optional(),
  })
  .refine(
    (data) => {
      if (data.startDate && data.endDate) {
        return data.endDate >= data.startDate;
      }
      return true;
    },
    { message: 'End date must be on or after start date', path: ['endDate'] },
  );

export const updateProjectSchema = z
  .object({
    title: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(4000).optional().nullable(),
    department: z.string().trim().min(1).max(60).optional(),
    status: projectStatusSchema.optional(),
    isArchived: z.boolean().optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  })
  .refine(
    (data) => {
      if (data.startDate && data.endDate) {
        return data.endDate >= data.startDate;
      }
      return true;
    },
    { message: 'End date must be on or after start date', path: ['endDate'] },
  );

export const updateProjectMembersSchema = z.object({
  members: z.array(
    z.object({
      userId: z.number().int().positive(),
      projectRole: z.enum(['lead', 'contributor', 'viewer']).default('contributor'),
    }),
  ),
});

export const createTaskSchema = z.object({
  projectId: z.number().int().positive(),
  title: z.string().trim().min(1, 'Task title is required').max(200),
  description: z.string().trim().max(10000).optional().nullable(),
  status: taskStatusSchema.default('todo'),
  priority: taskPrioritySchema.default('medium'),
  assigneeId: z.number().int().positive().optional().nullable(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  tags: z.array(z.string().trim().min(1).max(32)).max(12).default([]),
  isMilestone: z.boolean().default(false),
});

export const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(10000).optional().nullable(),
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  position: z.number().finite().optional(),
  assigneeId: z.number().int().positive().optional().nullable(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  tags: z.array(z.string().trim().min(1).max(32)).max(12).optional(),
  isMilestone: z.boolean().optional(),
});

export const createSubtaskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  assigneeId: z.number().int().positive().optional().nullable(),
});

export const updateSubtaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  isCompleted: z.boolean().optional(),
  position: z.number().int().min(0).optional(),
});

export const createCommentSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty').max(5000),
  mentionedUserIds: z.array(z.number().int().positive()).max(30).default([]),
});

export const updateCommentSchema = z.object({
  body: z.string().trim().min(1).max(5000),
  mentionedUserIds: z.array(z.number().int().positive()).max(30).default([]),
});

export const createInvitationSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(200),
  role: userRoleSchema.default('member'),
  department: z.string().trim().min(1).max(60).default('IT'),
});

export const updateTeamMemberSchema = z.object({
  role: userRoleSchema.optional(),
  department: z.string().trim().min(1).max(60).optional(),
  isActive: z.boolean().optional(),
  fullName: z.string().trim().min(1).max(120).optional(),
});

export const updateWorkspaceSettingsSchema = z.object({
  companyName: z.string().trim().min(1).max(120).optional(),
  requireInvite: z.boolean().optional(),
  allowedDomains: z.array(z.string().trim().min(3).max(100)).max(20).optional(),
  departments: z.array(z.string().trim().min(1).max(60)).min(1).max(30).optional(),
});

export const aiProjectPlanRequestSchema = z.object({
  goal: z.string().trim().max(1500).optional(),
});

export const aiCommitPlanSchema = z.object({
  tasks: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        description: z.string().trim().max(10000).optional().nullable(),
        status: taskStatusSchema.default('todo'),
        priority: taskPrioritySchema.default('medium'),
        dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
        tags: z.array(z.string().trim().min(1).max(32)).max(12).default([]),
        isMilestone: z.boolean().default(false),
        subtasks: z.array(z.string().trim().min(1).max(200)).max(10).default([]),
      }),
    )
    .min(1, 'Select at least one task to add')
    .max(20),
});

export const financeExpenseStatusSchema = z.enum(['draft', 'pending', 'approved', 'rejected', 'paid']);

export const createFinanceExpenseSchema = z.object({
  projectId: z.number().int().positive(),
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().trim().max(4000).optional().nullable(),
  amountCents: z.number().int().nonnegative('Amount must be zero or positive'),
  currency: z.string().trim().min(3).max(8).default('SZL'),
  category: z.string().trim().min(1).max(60).default('Other'),
  status: financeExpenseStatusSchema.default('pending'),
  incurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Incurred date must be YYYY-MM-DD'),
});

export const updateFinanceExpenseSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(4000).optional().nullable(),
  amountCents: z.number().int().nonnegative().optional(),
  currency: z.string().trim().min(3).max(8).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  status: financeExpenseStatusSchema.optional(),
  incurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  approvedById: z.number().int().positive().optional().nullable(),
});

export const updateProjectBudgetSchema = z.object({
  budgetAmountCents: z.number().int().nonnegative().nullable(),
});
