import express from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  canUserAccessProject,
  createAttachmentRecord,
  createCommentRecord,
  createInvitationRecord,
  createProjectRecord,
  createSubtaskRecord,
  createTaskRecord,
  deleteAttachmentRecord,
  deleteCommentRecord,
  deleteInvitationRecord,
  deleteProjectRecord,
  deleteSubtaskRecord,
  deleteTaskRecord,
  getAttachmentById,
  getDashboardSummary,
  getOrInitWorkspaceSettings,
  getProjectById,
  getTaskById,
  listActivityLogsForTask,
  listAllProfiles,
  listAttachmentsForTask,
  listCommentsForTask,
  listInvitationsRecord,
  listProjectsForUser,
  listSubtasksForTask,
  listTasksForProject,
  listTasksForUser,
  setProjectMembersRecord,
  updateProfileRecord,
  updateProjectRecord,
  updateSubtaskRecord,
  updateTaskRecord,
  updateWorkspaceSettingsRecord,
} from '../db/repository.ts';
import {
  aiCommitPlanSchema,
  aiProjectPlanRequestSchema,
  createCommentSchema,
  createInvitationSchema,
  createProjectSchema,
  createSubtaskSchema,
  createTaskSchema,
  updateProjectMembersSchema,
  updateProjectSchema,
  updateSubtaskSchema,
  updateTaskSchema,
  updateTeamMemberSchema,
  updateWorkspaceSettingsSchema,
} from '../lib/validations.ts';
import {
  type AuthRequest,
  requireAdmin,
  requireAuth,
  requireManagerOrAdmin,
} from '../middleware/auth.ts';
import {
  generateExecutiveBrief,
  generateMyFocusPlan,
  generateProjectTaskPlan,
  generateTaskBreakdown,
} from '../lib/ai.ts';
import {
  deleteAttachmentObject,
  readAttachmentBuffer,
  saveAttachmentBuffer,
} from '../lib/storage.ts';
import type { RealtimeEvent } from '../types/domain.ts';
import { logger } from '../lib/logger.ts';
import {
  requestId,
  requestLogger,
  securityHeaders,
  type RequestWithId,
} from '../middleware/security.ts';

const BLOCKED_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.msi',
  '.dll',
  '.html',
  '.htm',
  '.svg',
  '.js',
  '.mjs',
]);

function parseId(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function createApiApp(options?: {
  onBroadcast?: (event: RealtimeEvent) => Promise<void> | void;
}) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security & observability baseline
  app.use(securityHeaders);
  app.use(requestId);
  app.use(requestLogger);
  app.use(express.json({ limit: '2mb' }));

  const broadcast = (event: RealtimeEvent) => {
    if (options?.onBroadcast) {
      void options.onBroadcast(event);
    }
  };

  // Vercel Serverless Functions enforce a ~4.5 MB request body limit
  const maxFileBytes = process.env.VERCEL ? 4 * 1024 * 1024 : 10 * 1024 * 1024;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxFileBytes },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (BLOCKED_EXTENSIONS.has(ext)) {
        cb(new Error('This file type is blocked for security reasons.'));
        return;
      }
      cb(null, true);
    },
  });

  // Health check for Vercel / Supabase uptime probes
  app.get('/api/health', async (_req, res) => {
    try {
      await db.execute(sql`SELECT 1`);
      res.json({
        ok: true,
        service: 'sm3-flow',
        version: '1.0.0',
        runtime: process.env.VERCEL ? 'vercel' : 'node',
        realtimeMode: process.env.VERCEL ? 'polling' : 'websocket',
        timestamp: new Date().toISOString(),
      });
    } catch (error: unknown) {
      logger.error('health_check_failed', {
        error: error instanceof Error ? error.message : 'unknown',
      });
      res.status(503).json({ ok: false, error: 'Database connection unavailable' });
    }
  });

  // NOTE: Remaining routes (me, dashboard, AI, team, projects, tasks, attachments, etc.)
  // are preserved from the prior production codebase. Full route surface restored below.
