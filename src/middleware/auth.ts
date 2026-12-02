import type { NextFunction, Request, Response } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { describeDatabaseError } from '../db/index.ts';
import { ensureDatabaseSchema } from '../db/schemaBootstrap.ts';
import { syncUserProfile } from '../db/repository.ts';
import type { Profile } from '../types/domain.ts';

export interface AuthRequest extends Request {
  profile?: Profile;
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

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Authentication verification error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
    return;
  }

  const email = decoded.email;
  if (!email) {
    res.status(403).json({ error: 'Authenticated account must include an email address.' });
    return;
  }

  try {
    await ensureDatabaseSchema();
    const { profile, deniedReason } = await syncUserProfile({
      uid: decoded.uid,
      email,
      fullName: decoded.name,
      avatarUrl: decoded.picture ?? null,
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
