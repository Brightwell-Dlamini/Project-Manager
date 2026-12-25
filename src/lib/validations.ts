import { z } from 'zod';

export const userRoleSchema = z.enum(['admin', 'manager', 'member', 'client']);
export const projectStatusSchema = z.enum(['active', 'on_hold', 'completed']);
export const taskPrioritySchema = z.enum(['low', 'medium', 'high', 'urgent']);
export const taskStatusSchema = z.enum(['backlog', 'todo', 'in_progress', 'review', 'done']);

export const createProjectSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).optional().nullable(),
  department: z.string().trim().min(1).max(100).optional(),
  status: projectStatusSchema.optional(),
  startDate: z.string().trim().max(32).optional().nullable(),
  endDate: z.string().trim().max(32).optional().nullable(),
  budgetAmountCents: z.number().int().nonnegative().optional().nullable(),
  primaryClientId: z.number().int().positive().optional().nullable(),
  memberIds: z.array(z.number().int().positive()).optional(),
});

export const updateProjectSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(5000).optional().nullable(),
  department: z.string().trim().min(1).max(100).optional(),
  status: projectStatusSchema.optional(),
  isArchived: z.boolean().optional(),
  startDate: z.string().trim().max(32).optional().nullable(),
  endDate: z.string().trim().max(32).optional().nullable(),
  budgetAmountCents: z.number().int().nonnegative().optional().nullable(),
  primaryClientId: z.number().int().positive().optional().nullable(),
});

export const createTaskSchema = z.object({
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().max(10000).optional().nullable(),
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  position: z.number().optional(),
  assigneeId: z.number().int().positive().optional().nullable(),
  dueDate: z.string().trim().max(32).optional().nullable(),
  startDate: z.string().trim().max(32).optional().nullable(),
  blockedByTaskId: z.number().int().positive().optional().nullable(),
  isBlocked: z.boolean().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  isMilestone: z.boolean().optional(),
  clientVisible: z.boolean().optional(),
});

export const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().trim().max(10000).optional().nullable(),
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  position: z.number().optional(),
  assigneeId: z.number().int().positive().optional().nullable(),
  dueDate: z.string().trim().max(32).optional().nullable(),
  startDate: z.string().trim().max(32).optional().nullable(),
  blockedByTaskId: z.number().int().positive().optional().nullable(),
  isBlocked: z.boolean().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  isMilestone: z.boolean().optional(),
  clientVisible: z.boolean().optional(),
});

export const createInvitationSchema = z
  .object({
    email: z.string().trim().email().max(200),
    role: userRoleSchema.default('member'),
    department: z.string().trim().min(1).max(100).default('IT'),
    clientId: z.number().int().positive().nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.role === 'client' && (data.clientId === undefined || data.clientId === null)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Client invitations require a Client organization',
        path: ['clientId'],
      });
    }
  });

export const updateProfileRoleSchema = z
  .object({
    role: userRoleSchema.optional(),
    department: z.string().trim().min(1).max(100).optional(),
    isActive: z.boolean().optional(),
    fullName: z.string().trim().min(1).max(200).optional(),
    clientId: z.number().int().positive().nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.role === 'client' && (data.clientId === undefined || data.clientId === null)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Client users must be linked to a Client organization',
        path: ['clientId'],
      });
    }
  });

export const updateTeamMemberSchema = updateProfileRoleSchema;

export const updateWorkspaceSettingsSchema = z.object({
  companyName: z.string().trim().min(1).max(200).optional(),
  requireInvite: z.boolean().optional(),
  allowedDomains: z.array(z.string().trim().min(1).max(100)).optional(),
  departments: z.array(z.string().trim().min(1).max(100)).optional(),
});

export const addProjectMemberSchema = z.object({
  userId: z.number().int().positive(),
  projectRole: z.enum(['lead', 'contributor', 'viewer', 'client']).default('contributor'),
});

export const createFinanceExpenseSchema = z.object({
  projectId: z.number().int().positive(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).optional().nullable(),
  amountCents: z.number().int().positive(),
  currency: z.string().trim().min(3).max(8).default('SZL'),
  category: z.string().trim().min(1).max(100).default('Other'),
  status: z.enum(['draft', 'pending', 'approved', 'rejected', 'paid']).optional(),
  incurredOn: z.string().trim().min(4).max(32),
});

export const updateFinanceExpenseSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(5000).optional().nullable(),
  amountCents: z.number().int().positive().optional(),
  currency: z.string().trim().min(3).max(8).optional(),
  category: z.string().trim().min(1).max(100).optional(),
  status: z.enum(['draft', 'pending', 'approved', 'rejected', 'paid']).optional(),
  incurredOn: z.string().trim().min(4).max(32).optional(),
});

export const updateProjectBudgetSchema = z.object({
  budgetAmountCents: z.number().int().nonnegative().nullable(),
});

export const aiProjectPlanRequestSchema = z.object({
  projectId: z.number().int().positive(),
  goal: z.string().trim().min(1).max(2000).optional(),
});

export const aiCommitPlanSchema = z.object({
  projectId: z.number().int().positive(),
  tasks: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(300),
        description: z.string().trim().max(10000).optional().nullable(),
        priority: taskPrioritySchema.optional(),
        status: taskStatusSchema.optional(),
        dueOffsetDays: z.number().int().optional(),
        isMilestone: z.boolean().optional(),
        tags: z.array(z.string()).optional(),
        subtasks: z.array(z.string()).optional(),
      }),
    )
    .min(1)
    .max(40),
});

export const createProjectUpdateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().max(20000).default(''),
  isPublished: z.boolean().optional().default(false),
});

export const updateProjectUpdateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  body: z.string().trim().max(20000).optional(),
  isPublished: z.boolean().optional(),
});

export const createProjectRiskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).optional().nullable(),
  severity: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  status: z.enum(['open', 'mitigating', 'closed']).default('open'),
  ownerId: z.number().int().positive().optional().nullable(),
});

export const updateProjectRiskSchema = createProjectRiskSchema.partial();

export const createProjectDecisionSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().max(10000).default(''),
  decidedOn: z.string().trim().min(4).max(32),
});

export const createProjectDocumentMetaSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  clientShare: z.boolean().optional().default(false),
});

export const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(10000),
  mentionedUserIds: z.array(z.number().int().positive()).max(50).optional(),
});

export const createSubtaskSchema = z.object({
  title: z.string().trim().min(1).max(300),
  assigneeId: z.number().int().positive().optional().nullable(),
  position: z.number().int().optional(),
});

export const updateSubtaskSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  isCompleted: z.boolean().optional(),
  assigneeId: z.number().int().positive().optional().nullable(),
  position: z.number().int().optional(),
});

export const updateProjectMembersSchema = z.object({
  members: z
    .array(
      z.object({
        userId: z.number().int().positive(),
        projectRole: z.enum(['lead', 'contributor', 'viewer', 'client']).optional(),
      }),
    )
    .max(200),
});
