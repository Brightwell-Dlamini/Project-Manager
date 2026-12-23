/**
 * 1:1 direct messages between staff users.
 */
import { and, desc, eq, or, sql } from 'drizzle-orm';
import { db, describeDatabaseError } from './index.ts';
import { ensureDatabaseSchema } from './schemaBootstrap.ts';
import { profiles } from './schema.ts';
import { serializeProfile, toIso } from './helpers.ts';
import type { Profile } from '../types/domain.ts';

export type DmMessage = {
  id: number;
  conversationId: number;
  senderId: number;
  body: string;
  isRead: boolean;
  createdAt: string;
  sender?: Profile | null;
};

export type DmConversation = {
  id: number;
  otherUser: Profile;
  lastMessageAt: string;
  lastBody: string | null;
  unreadCount: number;
};

async function ensureDmTables(): Promise<void> {
  await ensureDatabaseSchema();
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS dm_conversations (
      id SERIAL PRIMARY KEY,
      user_low_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      user_high_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      last_message_at TIMESTAMP NOT NULL DEFAULT NOW(),
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      UNIQUE (user_low_id, user_high_id),
      CHECK (user_low_id < user_high_id)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS dm_messages (
      id SERIAL PRIMARY KEY,
      conversation_id INTEGER NOT NULL REFERENCES dm_conversations(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS idx_dm_messages_conv ON dm_messages (conversation_id, created_at DESC)
  `);
}

function pairIds(a: number, b: number): [number, number] {
  return a < b ? [a, b] : [b, a];
}

export async function listDmConversations(userId: number): Promise<DmConversation[]> {
  await ensureDmTables();
  const result = await db.execute(sql`
    SELECT
      c.id,
      c.user_low_id,
      c.user_high_id,
      c.last_message_at,
      (
        SELECT m.body FROM dm_messages m
        WHERE m.conversation_id = c.id
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT 1
      ) AS last_body,
      (
        SELECT COUNT(*)::int FROM dm_messages m
        WHERE m.conversation_id = c.id
          AND m.sender_id <> ${userId}
          AND m.is_read = FALSE
      ) AS unread_count
    FROM dm_conversations c
    WHERE c.user_low_id = ${userId} OR c.user_high_id = ${userId}
    ORDER BY c.last_message_at DESC
  `);
  const rows =
    (result as unknown as { rows?: Array<Record<string, unknown>> }).rows ??
    (Array.isArray(result) ? (result as Array<Record<string, unknown>>) : []);

  const profileRows = await db.select().from(profiles);
  const map = new Map(profileRows.map((p) => [p.id, serializeProfile(p)]));

  const out: DmConversation[] = [];
  for (const row of rows) {
    const low = Number(row.user_low_id);
    const high = Number(row.user_high_id);
    const otherId = low === userId ? high : low;
    const other = map.get(otherId);
    if (!other) continue;
    out.push({
      id: Number(row.id),
      otherUser: other,
      lastMessageAt:
        row.last_message_at instanceof Date
          ? row.last_message_at.toISOString()
          : String(row.last_message_at ?? new Date().toISOString()),
      lastBody: row.last_body == null ? null : String(row.last_body),
      unreadCount: Number(row.unread_count ?? 0),
    });
  }
  return out;
}

export async function getOrCreateDmConversation(
  userId: number,
  otherUserId: number,
): Promise<{ id: number }> {
  if (userId === otherUserId) throw new Error('Cannot message yourself');
  await ensureDmTables();
  const [low, high] = pairIds(userId, otherUserId);

  const existing = await db.execute(sql`
    SELECT id FROM dm_conversations
    WHERE user_low_id = ${low} AND user_high_id = ${high}
    LIMIT 1
  `);
  const existingRows =
    (existing as unknown as { rows?: Array<Record<string, unknown>> }).rows ??
    (Array.isArray(existing) ? (existing as Array<Record<string, unknown>>) : []);
  if (existingRows[0]) return { id: Number(existingRows[0].id) };

  const inserted = await db.execute(sql`
    INSERT INTO dm_conversations (user_low_id, user_high_id)
    VALUES (${low}, ${high})
    ON CONFLICT (user_low_id, user_high_id) DO UPDATE SET user_low_id = EXCLUDED.user_low_id
    RETURNING id
  `);
  const insRows =
    (inserted as unknown as { rows?: Array<Record<string, unknown>> }).rows ??
    (Array.isArray(inserted) ? (inserted as Array<Record<string, unknown>>) : []);
  if (!insRows[0]) throw new Error('Failed to create conversation');
  return { id: Number(insRows[0].id) };
}

export async function userInConversation(userId: number, conversationId: number): Promise<boolean> {
  await ensureDmTables();
  const result = await db.execute(sql`
    SELECT id FROM dm_conversations
    WHERE id = ${conversationId}
      AND (user_low_id = ${userId} OR user_high_id = ${userId})
    LIMIT 1
  `);
  const rows =
    (result as unknown as { rows?: unknown[] }).rows ??
    (Array.isArray(result) ? result : []);
  return rows.length > 0;
}

export async function listDmMessages(
  conversationId: number,
  limit = 100,
): Promise<DmMessage[]> {
  await ensureDmTables();
  const result = await db.execute(sql`
    SELECT id, conversation_id, sender_id, body, is_read, created_at
    FROM dm_messages
    WHERE conversation_id = ${conversationId}
    ORDER BY created_at ASC, id ASC
    LIMIT ${limit}
  `);
  const rows =
    (result as unknown as { rows?: Array<Record<string, unknown>> }).rows ??
    (Array.isArray(result) ? (result as Array<Record<string, unknown>>) : []);

  const profileRows = await db.select().from(profiles);
  const map = new Map(profileRows.map((p) => [p.id, serializeProfile(p)]));

  return rows.map((row) => ({
    id: Number(row.id),
    conversationId: Number(row.conversation_id),
    senderId: Number(row.sender_id),
    body: String(row.body ?? ''),
    isRead: Boolean(row.is_read),
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at ?? new Date().toISOString()),
    sender: map.get(Number(row.sender_id)) ?? null,
  }));
}

export async function sendDmMessage(
  conversationId: number,
  senderId: number,
  body: string,
): Promise<DmMessage> {
  await ensureDmTables();
  const trimmed = body.trim();
  if (!trimmed) throw new Error('Message cannot be empty');

  const inserted = await db.execute(sql`
    INSERT INTO dm_messages (conversation_id, sender_id, body)
    VALUES (${conversationId}, ${senderId}, ${trimmed})
    RETURNING id, conversation_id, sender_id, body, is_read, created_at
  `);
  await db.execute(sql`
    UPDATE dm_conversations SET last_message_at = NOW() WHERE id = ${conversationId}
  `);

  const rows =
    (inserted as unknown as { rows?: Array<Record<string, unknown>> }).rows ??
    (Array.isArray(inserted) ? (inserted as Array<Record<string, unknown>>) : []);
  const row = rows[0];
  if (!row) throw new Error('Failed to send message');

  const profileRows = await db.select().from(profiles).where(eq(profiles.id, senderId)).limit(1);
  const sender = profileRows[0] ? serializeProfile(profileRows[0]) : null;

  return {
    id: Number(row.id),
    conversationId: Number(row.conversation_id),
    senderId: Number(row.sender_id),
    body: String(row.body),
    isRead: Boolean(row.is_read),
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at ?? new Date().toISOString()),
    sender,
  };
}

export async function markDmConversationRead(
  conversationId: number,
  userId: number,
): Promise<void> {
  await ensureDmTables();
  await db.execute(sql`
    UPDATE dm_messages
    SET is_read = TRUE
    WHERE conversation_id = ${conversationId}
      AND sender_id <> ${userId}
      AND is_read = FALSE
  `);
}

export async function countUnreadDms(userId: number): Promise<number> {
  await ensureDmTables();
  const result = await db.execute(sql`
    SELECT COUNT(*)::int AS c
    FROM dm_messages m
    JOIN dm_conversations c ON c.id = m.conversation_id
    WHERE (c.user_low_id = ${userId} OR c.user_high_id = ${userId})
      AND m.sender_id <> ${userId}
      AND m.is_read = FALSE
  `);
  const rows =
    (result as unknown as { rows?: Array<Record<string, unknown>> }).rows ??
    (Array.isArray(result) ? (result as Array<Record<string, unknown>>) : []);
  return Number(rows[0]?.c ?? 0);
}
