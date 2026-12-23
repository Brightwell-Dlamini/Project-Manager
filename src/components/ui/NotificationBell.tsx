import { useCallback, useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { cn, formatDateTime } from '../../lib/utils';

type Note = {
  id: number;
  type?: string;
  title: string;
  body: string;
  taskId: number | null;
  projectId: number | null;
  isRead: boolean;
  createdAt: string;
};

export function NotificationBell({
  onOpenTask,
  onOpenMessages,
}: {
  onOpenTask?: (projectId: number, taskId: number) => void;
  onOpenMessages?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Note[]>([]);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ notifications: Note[]; unreadCount: number }>(
        '/api/notifications',
      );
      setItems(res.notifications);
      setUnread(res.unreadCount);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 45000);
    return () => window.clearInterval(t);
  }, [load]);

  const markAll = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    await load();
  };

  const openItem = async (n: Note) => {
    if (!n.isRead) {
      await apiFetch(`/api/notifications/${n.id}/read`, { method: 'POST' });
    }
    setOpen(false);
    if (n.type === 'dm' && onOpenMessages) {
      onOpenMessages();
    } else if (n.taskId && n.projectId && onOpenTask) {
      onOpenTask(n.projectId, n.taskId);
    }
    await load();
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Notifications"
        onClick={() => setOpen((v) => !v)}
        className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute top-1.5 right-1.5 h-4 min-w-[16px] px-1 rounded-full bg-red-600 text-[10px] font-semibold text-white flex items-center justify-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 cursor-default"
            aria-label="Close notifications"
            onClick={() => setOpen(false)}
          />
          <div className="absolute right-0 top-full mt-2 z-50 w-80 max-w-[90vw] rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#11161F] shadow-lg overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b border-stone-100 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Notifications
              </span>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={() => void markAll()}
                  className="text-[11px] text-[#9E721F] dark:text-[#E0B153] hover:underline cursor-pointer"
                >
                  Mark all read
                </button>
              )}
            </div>
            <div className="max-h-80 overflow-y-auto">
              {items.length === 0 ? (
                <p className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                  No notifications yet. Task assignments and direct messages will appear here.
                </p>
              ) : (
                items.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => void openItem(n)}
                    className={cn(
                      'w-full text-left px-3 py-2.5 border-b border-stone-50 dark:border-slate-800/80 hover:bg-stone-50 dark:hover:bg-slate-800/50 cursor-pointer',
                      !n.isRead && 'bg-[#C59436]/5',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {n.title}
                      </div>
                      {n.type === 'dm' && (
                        <span className="text-[10px] font-medium uppercase tracking-wide text-[#9E721F] dark:text-[#E0B153]">
                          DM
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                      {n.body}
                    </div>
                    <div className="mt-1 text-[10px] font-mono text-slate-400">
                      {formatDateTime(n.createdAt)}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
