import type { Express } from 'express';
import { z } from 'zod';
import {
  countUnreadDms,
  getOrCreateDmConversation,
  listDmConversations,
  listDmMessages,
  markDmConversationRead,
  sendDmMessage,
  userInConversation,
} from '../db/repoDm.ts';
import { createNotification } from '../db/notifications.ts';
import { listAllProfiles } from '../db/repository.ts';
import { type AuthRequest, requireAuth, requireStaff } from '../middleware/auth.ts';

const sendSchema = z.object({
  body: z.string().trim().min(1).max(8000),
});

const openSchema = z.object({
  userId: z.number().int().positive(),
});

export function registerDmRoutes(app: Express, deps: { parseId: (raw: string | undefined) => number | null }): void {
  const { parseId } = deps;

  app.get('/api/dm/conversations', requireAuth, requireStaff, async (req: AuthRequest, res) => {
    try {
      const conversations = await listDmConversations(req.profile!.id);
      const unreadTotal = await countUnreadDms(req.profile!.id);
      res.json({ conversations, unreadTotal });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load conversations' });
    }
  });

  app.get('/api/dm/unread-count', requireAuth, requireStaff, async (req: AuthRequest, res) => {
    try {
      res.json({ unreadTotal: await countUnreadDms(req.profile!.id) });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to count unread' });
    }
  });

  app.post('/api/dm/conversations', requireAuth, requireStaff, async (req: AuthRequest, res) => {
    const parsed = openSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payload' });
      return;
    }
    try {
      if (parsed.data.userId === req.profile!.id) {
        res.status(400).json({ error: 'Cannot message yourself' });
        return;
      }
      const members = await listAllProfiles();
      const other = members.find((m) => m.id === parsed.data.userId && m.isActive);
      if (!other || other.role === 'client') {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      const conv = await getOrCreateDmConversation(req.profile!.id, parsed.data.userId);
      res.status(201).json({ conversationId: conv.id, otherUser: other });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to open conversation' });
    }
  });

  app.get('/api/dm/conversations/:id/messages', requireAuth, requireStaff, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid conversation id' });
      return;
    }
    try {
      const allowed = await userInConversation(req.profile!.id, id);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const messages = await listDmMessages(id);
      await markDmConversationRead(id, req.profile!.id);
      res.json({ messages });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load messages' });
    }
  });

  app.post('/api/dm/conversations/:id/messages', requireAuth, requireStaff, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid conversation id' });
      return;
    }
    const parsed = sendSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid message' });
      return;
    }
    try {
      const allowed = await userInConversation(req.profile!.id, id);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const message = await sendDmMessage(id, req.profile!.id, parsed.data.body);

      // Notify the other participant
      const convs = await listDmConversations(req.profile!.id);
      const mine = convs.find((c) => c.id === id);
      if (mine) {
        await createNotification({
          userId: mine.otherUser.id,
          type: 'dm',
          title: `Message from ${req.profile!.fullName || req.profile!.email}`,
          body: parsed.data.body.slice(0, 140),
          taskId: null,
          projectId: null,
        });
      }

      res.status(201).json({ message });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to send message' });
    }
  });
}
