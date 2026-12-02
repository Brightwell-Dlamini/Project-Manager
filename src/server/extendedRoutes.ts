/**
 * Extended API routes for SM3 Flow.
 * Project mutations, tasks, AI planning, subtasks, comments, attachments.
 */
import type { Express, RequestHandler } from 'express';
import {
  canUserAccessProject,
  createAttachmentRecord,
  createCommentRecord,
  createSubtaskRecord,
  createTaskRecord,
  deleteAttachmentRecord,
  deleteCommentRecord,
  deleteProjectRecord,
  deleteSubtaskRecord,
  deleteTaskRecord,
  getAttachmentById,
  getProjectById,
  getTaskById,
  listActivityLogsForTask,
  listAttachmentsForTask,
  listCommentsForTask,
  listSubtasksForTask,
  listTasksForProject,
  setProjectMembersRecord,
  updateProjectRecord,
  updateSubtaskRecord,
  updateTaskRecord,
} from '../db/repository.ts';
import {
  aiCommitPlanSchema,
  aiProjectPlanRequestSchema,
  createCommentSchema,
  createSubtaskSchema,
  createTaskSchema,
  updateProjectMembersSchema,
  updateProjectSchema,
  updateSubtaskSchema,
  updateTaskSchema,
} from '../lib/validations.ts';
import {
  type AuthRequest,
  requireAdmin,
  requireAuth,
  requireManagerOrAdmin,
} from '../middleware/auth.ts';
import {
  generateProjectTaskPlan,
  generateTaskBreakdown,
} from '../lib/ai.ts';
import {
  deleteAttachmentObject,
  readAttachmentBuffer,
  saveAttachmentBuffer,
} from '../lib/storage.ts';
import type { RealtimeEvent } from '../types/domain.ts';

type Deps = {
  broadcast: (event: RealtimeEvent) => void;
  upload: RequestHandler;
  parseId: (raw: string | undefined) => number | null;
};

export function registerExtendedRoutes(app: Express, deps: Deps): void {
  const { broadcast, upload, parseId } = deps;

  // Placeholder - full routes loaded in subsequent commit if needed
  // This file will be completed with all remaining routes.
  void broadcast;
  void upload;
  void parseId;
  void app;
}
