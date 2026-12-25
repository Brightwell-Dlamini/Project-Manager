import type { Express } from 'express';
import {
  countUnreadNotifications,
  listNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
} from '../db/notifications.ts';
import { type AuthRequest, requireAuth } from '../middleware/auth.ts';

export function registerNotificationRoutes(app: Express): void {
  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [notifications, unreadCount] = await Promise.all([
        listNotificationsForUser(req.profile!.id, 40),
        countUnreadNotifications(req.profile!.id),
      ]);
      res.json({ notifications, unreadCount });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load notifications';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid notification ID' });
      return;
    }
    try {
      const ok = await markNotificationRead(req.profile!.id, id);
      if (!ok) {
        res.status(404).json({ error: 'Notification not found' });
        return;
      }
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update notification';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      await markAllNotificationsRead(req.profile!.id);
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to mark notifications read';
      res.status(500).json({ error: message });
    }
  });
}
