import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Flag,
  MessageSquare,
  Megaphone,
  UserPlus,
  X,
} from 'lucide-react';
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

function relativeTime(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return formatDateTime(iso);
  const sec = Math.round((Date.now() - t) / 1000);
  if (sec < 45) return 'Just now';
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  if (sec < 86400 * 7) return `${Math.floor(sec / 86400)}d ago`;
  return formatDateTime(iso);
}

function TypeIcon({ type }: { type?: string }) {
  const cls = 'h-3.5 w-3.5 shrink-0';
  switch (type) {
    case 'dm':
      return <MessageSquare className={cn(cls, 'text-sky-600')} />;
    case 'task_assigned':
      return <UserPlus className={cn(cls, 'text-emerald-600')} />;
    case 'task_status':
      return <Flag className={cn(cls, 'text-amber-600')} />;
    case 'project_update':
      return <Megaphone className={cn(cls, 'text-[#9E721F]')} />;
    case 'risk':
      return <AlertTriangle className={cn(cls, 'text-red-600')} />;
    case 'milestone':
      return <Flag className={cn(cls, 'text-violet-600')} />;
    default:
      return <Bell className={cn(cls, 'text-slate-400')} />;
  }
}

function typeLabel(type?: string): string | null {
  switch (type) {
    case 'dm':
      return 'DM';
    case 'task_assigned':
      return 'Assigned';
    case 'task_status':
      return 'Status';
    case 'project_update':
      return 'Update';
    case 'risk':
      return 'Risk';
    case 'milestone':
      return 'Milestone';
    default:
      return null;
  }
}

export function NotificationBell({
  onOpenTask,
  onOpenMessages,
  onOpenProject,
}: {
  onOpenTask?: (projectId: number, taskId: number) => void;
  onOpenMessages?: () => void;
  onOpenProject?: (projectId: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Note[]>([]);
  const [unread, setUnread] = useState(0);
  const [marking, setMarking] = useState(false);
  const [pulse, setPulse] = useState(false);
  const [toast, setToast] = useState<Note | null>(null);
  const prevUnread = useRef(0);
  const seenIds = useRef<Set<number>>(new Set());
  const primed = useRef(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ notifications: Note[]; unreadCount: number }>(
        '/api/notifications',
      );
      const nextItems = res.notifications ?? [];
      const nextUnread = res.unreadCount ?? 0;

      if (primed.current) {
        if (nextUnread > prevUnread.current) {
          setPulse(true);
          window.setTimeout(() => setPulse(false), 1800);
          const newest = nextItems.find((n) => !n.isRead && !seenIds.current.has(n.id));
          if (newest && !open) {
            setToast(newest);
            window.setTimeout(() => setToast((t) => (t?.id === newest.id ? null : t)), 5200);
          }
        }
      } else {
        primed.current = true;
      }

      for (const n of nextItems) seenIds.current.add(n.id);
      prevUnread.current = nextUnread;
      setItems(nextItems);
      setUnread(nextUnread);
    } catch {
      // silent
    }
  }, [open]);

  useEffect(() => {
    void load();
    const intervalMs = open ? 12000 : 35000;
    const t = window.setInterval(() => void load(), intervalMs);
    return () => window.clearInterval(t);
  }, [load, open]);

  const markAll = async () => {
    setMarking(true);
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      await load();
    } finally {
      setMarking(false);
    }
  };

  const openItem = async (n: Note) => {
    if (!n.isRead) {
      await apiFetch(`/api/notifications/${n.id}/read`, { method: 'POST' });
    }
    setOpen(false);
    setToast(null);
    if (n.type === 'dm' && onOpenMessages) {
      onOpenMessages();
    } else if (n.taskId && n.projectId && onOpenTask) {
      onOpenTask(n.projectId, n.taskId);
    } else if (n.projectId && onOpenProject) {
      onOpenProject(n.projectId);
    }
    await load();
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={unread > 0 ? `${unread} unread notifications` : 'Notifications'}
        onClick={() => {
          setOpen((v) => !v);
          setToast(null);
        }}
        className={cn(
          'relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer transition-colors',
          open && 'bg-stone-100 dark:bg-slate-800',
          pulse && 'ring-2 ring-[#C59436]/60',
        )}
      >
        <Bell
          className={cn(
            'h-4 w-4 transition-transform',
            unread > 0 && 'text-[#9E721F] dark:text-[#E0B153]',
            pulse && 'animate-bounce',
          )}
        />
        {unread > 0 && (
          <span
            className={cn(
              'absolute top-1 right-1 h-[18px] min-w-[18px] px-1 rounded-full bg-red-600 text-[10px] font-bold text-white flex items-center justify-center shadow-sm ring-2 ring-white dark:ring-[#0F141C]',
              pulse && 'animate-pulse scale-110',
            )}
          >
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {toast && !open && (
        <div className="fixed z-[60] left-3 right-3 sm:left-auto sm:right-4 sm:w-[min(20rem,92vw)] bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
          <button
            type="button"
            onClick={() => void openItem(toast)}
            className="w-full text-left rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#11161F] shadow-2xl p-3 cursor-pointer hover:border-[#C59436]/50 transition-colors"
          >
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5">
                <TypeIcon type={toast.type} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">
                  {toast.title}
                </p>
                {toast.body && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 mt-0.5">
                    {toast.body}
                  </p>
                )}
                <p className="text-[10px] text-slate-400 mt-1 font-mono">{relativeTime(toast.createdAt)}</p>
              </div>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={(e) => {
                  e.stopPropagation();
                  setToast(null);
                }}
                className="p-0.5 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer min-h-[28px] min-w-[28px] flex items-center justify-center"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </button>
        </div>
      )}

      {open && (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 cursor-default"
            aria-label="Close notifications"
            onClick={() => setOpen(false)}
          />
          <div className="fixed sm:absolute inset-x-3 sm:inset-x-auto sm:right-0 top-[calc(52px+0.5rem)] sm:top-full sm:mt-2 z-50 w-auto sm:w-[min(22rem,92vw)] max-h-[min(28rem,70vh)] rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#11161F] shadow-xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-stone-100 dark:border-slate-800 bg-stone-50/80 dark:bg-slate-900/50 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Notifications
                </span>
                {unread > 0 && (
                  <span className="text-[10px] font-semibold tabular-nums px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300">
                    {unread} new
                  </span>
                )}
              </div>
              {unread > 0 && (
                <button
                  type="button"
                  disabled={marking}
                  onClick={() => void markAll()}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9E721F] dark:text-[#E0B153] hover:underline cursor-pointer disabled:opacity-50 min-h-[32px]"
                >
                  <CheckCheck className="h-3 w-3" />
                  Mark all read
                </button>
              )}
            </div>
            <div className="overflow-y-auto flex-1">
              {items.length === 0 ? (
                <div className="p-6 text-center space-y-1.5">
                  <Bell className="h-8 w-8 mx-auto text-slate-300 dark:text-slate-600" />
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    You're all caught up
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-relaxed">
                    Assignments, status changes, client updates, and direct messages land here.
                  </p>
                </div>
              ) : (
                items.map((n) => {
                  const label = typeLabel(n.type);
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => void openItem(n)}
                      className={cn(
                        'w-full text-left px-3 py-3 sm:py-2.5 border-b border-stone-50 dark:border-slate-800/80 hover:bg-stone-50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors min-h-[52px]',
                        !n.isRead && 'bg-[#C59436]/8 dark:bg-[#C59436]/10',
                      )}
                    >
                      <div className="flex gap-2.5">
                        <div className="mt-0.5">
                          <TypeIcon type={n.type} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">
                              {n.title}
                            </div>
                            {!n.isRead && (
                              <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#9E721F] shrink-0" />
                            )}
                          </div>
                          {n.body && (
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 mt-0.5">
                              {n.body}
                            </div>
                          )}
                          <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400">
                            <span className="font-mono">{relativeTime(n.createdAt)}</span>
                            {label && (
                              <span className="uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">
                                {label}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
