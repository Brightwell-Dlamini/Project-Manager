import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { workspaceSettings } from './schema.ts';
import { dbError } from './helpers.ts';

export async function getOrInitWorkspaceSettings() {
  try {
    const existing = await db.select().from(workspaceSettings).limit(1);
    if (existing.length > 0) {
      return existing[0];
    }
    const inserted = await db
      .insert(workspaceSettings)
      .values({
        companyName: 'SM3 Flow',
        requireInvite: false,
        allowedDomains: [],
        departments: ['IT', 'Product', 'Design', 'Operations', 'Marketing', 'Finance', 'Leadership'],
      })
      .returning();
    return inserted[0];
  } catch (error) {
    throw dbError('Failed to load workspace settings', error);
  }
}

export async function updateWorkspaceSettingsRecord(data: {
  companyName?: string;
  requireInvite?: boolean;
  allowedDomains?: string[];
  departments?: string[];
}) {
  try {
    const current = await getOrInitWorkspaceSettings();
    const updated = await db
      .update(workspaceSettings)
      .set({
        ...(data.companyName !== undefined ? { companyName: data.companyName } : {}),
        ...(data.requireInvite !== undefined ? { requireInvite: data.requireInvite } : {}),
        ...(data.allowedDomains !== undefined ? { allowedDomains: data.allowedDomains } : {}),
        ...(data.departments !== undefined ? { departments: data.departments } : {}),
        updatedAt: new Date(),
      })
      .where(eq(workspaceSettings.id, current.id))
      .returning();
    return updated[0];
  } catch (error) {
    throw dbError('Failed to update workspace settings', error);
  }
}
