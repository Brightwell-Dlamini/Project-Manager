import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { invitations, profiles } from './schema.ts';
import type { Profile, UserRole } from '../types/domain.ts';
import { dbError, toIso, serializeProfile } from './helpers.ts';
import { getOrInitWorkspaceSettings } from './repoSettings.ts';

export async function syncUserProfile(params: {
  uid: string;
  email: string;
  fullName?: string;
  avatarUrl?: string | null;
}): Promise<{ profile: Profile; deniedReason?: string }> {
  try {
    const normalizedEmail = params.email.trim().toLowerCase();
    const existing = await db.select().from(profiles).where(eq(profiles.uid, params.uid)).limit(1);

    if (existing.length > 0) {
      const current = existing[0];
      if (!current.isActive) {
        return {
          profile: serializeProfile(current),
          deniedReason: 'Your workspace account has been deactivated by an administrator.',
        };
      }
      const nextName =
        current.fullName && current.fullName.trim().length > 0
          ? current.fullName
          : params.fullName || normalizedEmail.split('@')[0];
      const nextAvatar = params.avatarUrl ?? current.avatarUrl;
      if (nextName !== current.fullName || nextAvatar !== current.avatarUrl || current.email !== normalizedEmail) {
        const updated = await db
          .update(profiles)
          .set({
            email: normalizedEmail,
            fullName: nextName,
            avatarUrl: nextAvatar,
            updatedAt: new Date(),
          })
          .where(eq(profiles.id, current.id))
          .returning();
        return { profile: serializeProfile(updated[0]) };
      }
      return { profile: serializeProfile(current) };
    }

    const byEmail = await db.select().from(profiles).where(eq(profiles.email, normalizedEmail)).limit(1);
    if (byEmail.length > 0) {
      const updated = await db
        .update(profiles)
        .set({
          uid: params.uid,
          avatarUrl: params.avatarUrl ?? byEmail[0].avatarUrl,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, byEmail[0].id))
        .returning();
      const prof = serializeProfile(updated[0]);
      if (!prof.isActive) {
        return {
          profile: prof,
          deniedReason: 'Your workspace account has been deactivated by an administrator.',
        };
      }
      return { profile: prof };
    }

    const countRes = await db.select({ count: sql<number>`count(*)::int` }).from(profiles);
    const isFirstUser = (countRes[0]?.count ?? 0) === 0;

    let assignedRole: UserRole = isFirstUser ? 'admin' : 'member';
    let assignedDepartment = isFirstUser ? 'Leadership' : 'IT';
    let assignedClientId: number | null = null;

    if (!isFirstUser) {
      const settings = await getOrInitWorkspaceSettings();
      const inviteRows = await db
        .select()
        .from(invitations)
        .where(and(eq(invitations.email, normalizedEmail), isNull(invitations.acceptedAt)))
        .limit(1);

      const invite = inviteRows[0];
      const isValidInvite = invite && new Date(invite.expiresAt) > new Date();

      const emailDomain = normalizedEmail.split('@')[1] ?? '';
      const domainAllowed =
        (settings.allowedDomains as string[]).length > 0 &&
        (settings.allowedDomains as string[]).some((d) => d.toLowerCase() === emailDomain);

      if (isValidInvite) {
        assignedRole = invite.role;
        assignedDepartment = invite.department;
        assignedClientId = invite.clientId ?? null;
        await db.update(invitations).set({ acceptedAt: new Date() }).where(eq(invitations.id, invite.id));
      } else if (settings.requireInvite && !domainAllowed) {
        return {
          profile: {
            id: 0,
            uid: params.uid,
            email: normalizedEmail,
            fullName: params.fullName || '',
            avatarUrl: params.avatarUrl ?? null,
            department: '',
            role: 'member',
            clientId: null,
            isActive: false,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          deniedReason: 'Access restricted: an administrator invitation is required to join this workspace.',
        };
      } else if ((settings.allowedDomains as string[]).length > 0 && !domainAllowed) {
        return {
          profile: {
            id: 0,
            uid: params.uid,
            email: normalizedEmail,
            fullName: params.fullName || '',
            avatarUrl: params.avatarUrl ?? null,
            department: '',
            role: 'member',
            clientId: null,
            isActive: false,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          deniedReason: 'Access restricted to approved company email domains or invited users.',
        };
      }
    }

    const fallbackName =
      params.fullName && params.fullName.trim().length > 0
        ? params.fullName.trim()
        : normalizedEmail.split('@')[0];

    const inserted = await db
      .insert(profiles)
      .values({
        uid: params.uid,
        email: normalizedEmail,
        fullName: fallbackName,
        avatarUrl: params.avatarUrl ?? null,
        department: assignedDepartment,
        role: assignedRole,
        clientId: assignedRole === 'client' ? assignedClientId : null,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: profiles.uid,
        set: { email: normalizedEmail, updatedAt: new Date() },
      })
      .returning();

    return { profile: serializeProfile(inserted[0]) };
  } catch (error) {
    throw dbError('Failed to synchronize user profile', error);
  }
}

export async function listAllProfiles(): Promise<Profile[]> {
  try {
    const rows = await db.select().from(profiles).orderBy(asc(profiles.fullName));
    return rows.map(serializeProfile);
  } catch (error) {
    throw dbError('Failed to list profiles', error);
  }
}

export async function updateProfileRecord(
  userId: number,
  data: Partial<{
    role: UserRole;
    department: string;
    isActive: boolean;
    fullName: string;
    clientId: number | null;
  }>,
): Promise<Profile | null> {
  try {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (data.role !== undefined) patch.role = data.role;
    if (data.department !== undefined) patch.department = data.department;
    if (data.isActive !== undefined) patch.isActive = data.isActive;
    if (data.fullName !== undefined) patch.fullName = data.fullName;
    if (data.clientId !== undefined) patch.clientId = data.clientId;
    // Staff should not retain a client org link
    if (data.role !== undefined && data.role !== 'client') {
      patch.clientId = null;
    }
    const updated = await db
      .update(profiles)
      .set(patch)
      .where(eq(profiles.id, userId))
      .returning();
    return updated[0] ? serializeProfile(updated[0]) : null;
  } catch (error) {
    throw dbError('Failed to update profile', error);
  }
}

export async function listInvitationsRecord() {
  try {
    const rows = await db.select().from(invitations).orderBy(invitations.createdAt);
    return rows.map((r) => ({
      id: r.id,
      email: r.email,
      role: r.role,
      department: r.department,
      clientId: r.clientId ?? null,
      invitedById: r.invitedById,
      acceptedAt: toIso(r.acceptedAt),
      expiresAt: toIso(r.expiresAt) ?? new Date().toISOString(),
      createdAt: toIso(r.createdAt) ?? new Date().toISOString(),
    }));
  } catch (error) {
    throw dbError('Failed to list invitations', error);
  }
}

export async function createInvitationRecord(
  invitedById: number,
  input: { email: string; role: UserRole; department: string; clientId?: number | null },
) {
  try {
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 14);
    const clientId = input.role === 'client' ? (input.clientId ?? null) : null;
    if (input.role === 'client' && !clientId) {
      throw new Error('Client invitations require a Client organization');
    }
    const inserted = await db
      .insert(invitations)
      .values({
        email: input.email.trim().toLowerCase(),
        role: input.role,
        department: input.department,
        clientId,
        invitedById,
        expiresAt,
      })
      .returning();
    const r = inserted[0];
    return {
      id: r.id,
      email: r.email,
      role: r.role,
      department: r.department,
      clientId: r.clientId ?? null,
      invitedById: r.invitedById,
      acceptedAt: null,
      expiresAt: toIso(r.expiresAt) ?? expiresAt.toISOString(),
      createdAt: toIso(r.createdAt) ?? new Date().toISOString(),
    };
  } catch (error) {
    throw dbError('Failed to create invitation', error);
  }
}

export async function deleteInvitationRecord(id: number): Promise<boolean> {
  try {
    const deleted = await db.delete(invitations).where(eq(invitations.id, id)).returning({ id: invitations.id });
    return deleted.length > 0;
  } catch (error) {
    throw dbError('Failed to delete invitation', error);
  }
}
