import { useEffect, useRef } from 'react';
import { auth } from '../lib/firebase';
import type { RealtimeEvent } from '../types/domain';

const POLL_INTERVAL_MS = 15000;

export function useRealtime(
  enabled: boolean,
  mode: 'websocket' | 'polling',
  onEvent: (event: RealtimeEvent) => void,
  onPoll?: () => void,
) {
  const eventRef = useRef(onEvent);
  const pollRef = useRef(onPoll);
  eventRef.current = onEvent;
  pollRef.current = onPoll;

  useEffect(() => {
    if (!enabled) return;

    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pollTimer: number | null = null;
    let disposed = false;
    let attempt = 0;
    let openedOnce = false;
    let activeMode: 'websocket' | 'polling' = mode;

    const startPolling = () => {
      if (pollTimer !== null || disposed) return;
      pollTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          pollRef.current?.();
        }
      }, POLL_INTERVAL_MS);
    };

    const handleVisibilityChange = () => {
      if (activeMode === 'polling' && document.visibilityState === 'visible') {
        pollRef.current?.();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (activeMode === 'polling') {
      startPolling();
      return () => {
        disposed = true;
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        if (pollTimer !== null) window.clearInterval(pollTimer);
      };
    }

    const connect = async () => {
      if (disposed || activeMode !== 'websocket') return;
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
          openedOnce = true;
        };

        socket.onmessage = (msg) => {
          try {
            const parsed = JSON.parse(msg.data) as RealtimeEvent | { type: string };
            if (parsed && 'projectId' in parsed) {
              eventRef.current(parsed as RealtimeEvent);
            }
          } catch {
            // Ignore malformed message
          }
        };

        socket.onclose = () => {
          if (disposed) return;
          // If WebSocket is unsupported by hosting (e.g. serverless) and never opened,
          // gracefully switch to visibility-aware polling without reconnect spam.
          if (!openedOnce && attempt >= 1) {
            activeMode = 'polling';
            startPolling();
            return;
          }
          attempt += 1;
          const delay = Math.min(1000 * 2 ** Math.min(attempt, 4), 15000);
          reconnectTimer = window.setTimeout(connect, delay);
        };
      } catch {
        if (!disposed) {
          activeMode = 'polling';
          startPolling();
        }
      }
    };

    void connect();

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (
        socket &&
        (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)
      ) {
        socket.close();
      }
    };
  }, [enabled, mode]);
}
