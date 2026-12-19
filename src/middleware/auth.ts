import type { NextFunction, Request, Response } from 'express';
import {
  SupabaseAuthConfigError,
  verifySupabaseAccessToken,
  type VerifiedSupabaseUser,
} from '../lib/supabase-admin.ts';
import { describeDatabaseError } from '../db/index.ts';
import { ensureDatabaseSchema } from '../db/schemaBootstrap.ts';
import { syncUserProfile } from '../db/repository.ts';
import type { Profile } from '../types/domain.ts';

export interface AuthRequest extends Request {
  profile?: Profile;
}

/** Workspace staff (not external clients). */
export function isStaff(profile: Profile | null | undefined): boolean {
  if (!profile) return false;
  return profile.role === 'admin' || profile.role === 'manager' || profile.role === 'member';
}

export function isClient(profile: Profile | null | undefined): boolean {
  return profile?.role === 'client';
}

/** Admins, managers, or Finance department — never clients. */
export function canAccessFinance(profile: Profile | null | undefined): boolean {
  if (!profile || profile.role === 'client') return false;
  if (profile.role === 'admin' || profile.role === 'manager') return true;
  return (profile.department || '').trim().toLowerCase() === 'finance';
}

/** Managers/admins only — expense approve / reject / mark paid. */
export function canApproveFinance(profile: Profile | null | undefined): boolean {
  if (!profile) return false;
  return profile.role === 'admin' || profile.role === 'manager';
}

/** Admins, managers, or Finance dept — set project budgets. */
export function canEditBudgets(profile: Profile | null | undefined): boolean {
  return canAccessFinance(profile);
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty authentication token' });
    return;
  }

  let verifiedUser: VerifiedSupabaseUser;
  try {
    verifiedUser = await verifySupabaseAccessToken(token);
  } catch (error) {
    if (error instanceof SupabaseAuthConfigError) {
      res.status(503).json({ error: error.message });
      return;
    }
    console.warn('Authentication verification failed:', error instanceof Error ? error.message : error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session token' });
    return;
  }

  if (!verifiedUser.email) {
    res.status(403).json({ error: 'Authenticated account must include an email address.' });
    return;
  }

  try {
    await ensureDatabaseSchema();
    const { profile, deniedReason } = await syncUserProfile({
      uid: verifiedUser.uid,
      email: verifiedUser.email,
      fullName: verifiedUser.fullName,
      avatarUrl: verifiedUser.avatarUrl,
    });

    if (deniedReason) {
      res.status(403).json({ error: deniedReason });
      return;
    }

    req.profile = profile;
    next();
  } catch (error) {
    const message = describeDatabaseError(error);
    console.warn('Profile sync database unavailable:', message);
    res.status(503).json({ error: message });
  }
};

export const requireStaff = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.profile) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  if (!isStaff(req.profile)) {
    res.status(403).json({ error: 'Forbidden: This area is limited to internal team members.' });
    return;
  }
  next();
};

export const requireManagerOrAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.profile) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  if (req.profile.role !== 'admin' && req.profile.role !== 'manager') {
    res.status(403).json({ error: 'Forbidden: Manager or Administrator access required' });
    return;
  }
  next();
};

export const requireAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.profile) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  if (req.profile.role !== 'admin') {
    res.status(403).json({ error: 'Forbidden: Administrator access required' });
    return;
  }
  next();
};

export const requireFinanceAccess = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.profile) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  if (!canAccessFinance(req.profile)) {
    res.status(403).json({
      error:
        'Forbidden: Finance module is limited to administrators, managers, and Finance department members.',
    });
    return;
  }
  next();
};

/** Block clients from mutating tasks, subtasks, comments, attachments. */
export const rejectClientWrites = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (req.profile && isClient(req.profile)) {
    res.status(403).json({ error: 'Clients have read-only access to projects and tasks.' });
    return;
  }
  next();
};
