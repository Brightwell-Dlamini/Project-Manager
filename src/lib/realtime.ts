import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { adminAuth } from './firebase-admin.ts';
import { canUserAccessProject, syncUserProfile } from '../db/repository.ts';
import type { Profile, RealtimeEvent } from '../types/domain.ts';

interface ClientMeta {
  socket: WebSocket;
  profile: Profile;
}

const connectedClients = new Set<ClientMeta>();

export function setupRealtimeWebSocket(server: HttpServer) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (pathname !== '/ws') {
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', async (socket, req) => {
    try {
      const requestUrl = new URL(req.url ?? '/', 'http://localhost');
      const token = requestUrl.searchParams.get('token');
      if (!token) {
        socket.close(4001, 'Missing auth token');
        return;
      }

      const decoded = await adminAuth.verifyIdToken(token);
      if (!decoded.email) {
        socket.close(4003, 'Email required');
        return;
      }

      const { profile, deniedReason } = await syncUserProfile({
        uid: decoded.uid,
        email: decoded.email,
        fullName: decoded.name,
        avatarUrl: decoded.picture ?? null,
      });

      if (deniedReason) {
        socket.close(4003, deniedReason);
        return;
      }

      const client: ClientMeta = { socket, profile };
      connectedClients.add(client);

      socket.send(JSON.stringify({ type: 'connected', profileId: profile.id }));

      socket.on('close', () => {
        connectedClients.delete(client);
      });

      socket.on('error', () => {
        connectedClients.delete(client);
      });
    } catch (error) {
      console.error('WebSocket auth failed:', error);
      socket.close(4001, 'Invalid auth token');
    }
  });

  return wss;
}

export async function broadcastProjectEvent(event: RealtimeEvent) {
  if (connectedClients.size === 0) return;

  const payload = JSON.stringify(event);
  await Promise.all(
    Array.from(connectedClients).map(async (client) => {
      if (client.socket.readyState !== WebSocket.OPEN) return;
      try {
        const allowed = await canUserAccessProject(client.profile, event.projectId);
        if (allowed) {
          client.socket.send(payload);
        }
      } catch {
        // Ignore transient permission check error on stale socket
      }
    }),
  );
}
