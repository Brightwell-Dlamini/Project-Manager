import { describeDatabaseError } from './index.ts';
import { profiles } from './schema.ts';
import type { Profile } from '../types/domain.ts';

export function dbError(message: string, cause: unknown): Error {
  console.error(message, cause);
  return new Error(describeDatabaseError(cause), { cause });
}

export function toIso(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : String(val);
}

export function serializeProfile(row: typeof profiles.$inferSelect): Profile {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    avatarUrl: row.avatarUrl,
    department: row.department,
    role: row.role,
    clientId: row.clientId ?? null,
    isActive: row.isActive,
    createdAt: toIso(row.createdAt) ?? new Date().toISOString(),
    updatedAt: toIso(row.updatedAt) ?? new Date().toISOString(),
  };
}
