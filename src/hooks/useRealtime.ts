import { useEffect, useRef } from 'react';
import { auth } from '../lib/firebase';
import type { RealtimeEvent } from '../types/domain';

export function useRealtime(
  enabled: boolean,
  onEvent: (event: RealtimeEvent) => void,
) {
  const callbackRef = useRef(onEvent);
  callbackRef.current = onEvent;

  useEffect(() => {
    if (!enabled) return;

    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;
    let attempt = 0;

    const connect = async () => {
      if (disposed) return;
      const user = auth.currentUser;
      if (!user) return;

      try {
        const token = await user.getIdToken();
        if (disposed) return;

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
        socket = new WebSocket(wsUrl);

        socket.onopen = () => {
          attempt = 0;
        };

        socket.onmessage = (msg) => {
          try {
            const parsed = JSON.parse(msg.data) as RealtimeEvent | { type: string };
            if (parsed && 'projectId' in parsed) {
              callbackRef.current(parsed as RealtimeEvent);
            }
          } catch {
            // Ignore malformed message
          }
        };

        socket.onclose = () => {
          if (disposed) return;
          attempt += 1;
          const delay = Math.min(1000 * 2 ** Math.min(attempt, 4), 15000);
          reconnectTimer = window.setTimeout(connect, delay);
        };
      } catch {
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      }
    };

    void connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        socket.close();
      }
    };
  }, [enabled]);
}
