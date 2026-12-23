import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCheck, Loader2, MessageSquare, Search, Send } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { cn, formatDateTime } from '../../lib/utils';
import type { Profile } from '../../types/domain';
import { Avatar, Button, Input } from '../ui/Primitives';

type DmConversation = {
  id: number;
  otherUser: Profile;
  lastMessageAt: string;
  lastBody: string | null;
  unreadCount: number;
};

type DmMessage = {
  id: number;
  conversationId: number;
  senderId: number;
  body: string;
  isRead: boolean;
  createdAt: string;
  sender?: Profile | null;
};

export function MessagesView({
  currentUser,
  team,
  onUnreadChange,
}: {
  currentUser: Profile;
  team: Profile[];
  onUnreadChange?: (count: number) => void;
}) {
  const [conversations, setConversations] = useState<DmConversation[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<DmMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [peopleQuery, setPeopleQuery] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      setError(null);
      const res = await apiFetch<{ conversations: DmConversation[]; unreadTotal?: number }>(
        '/api/dm/conversations',
      );
      const list = res.conversations ?? [];
      setConversations(list);
      const total =
        typeof res.unreadTotal === 'number'
          ? res.unreadTotal
          : list.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
      onUnreadChange?.(total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load messages');
    } finally {
      setLoadingList(false);
    }
  }, [onUnreadChange]);

  useEffect(() => {
    void loadConversations();
    const t = window.setInterval(() => void loadConversations(), 15000);
    return () => window.clearInterval(t);
  }, [loadConversations]);

  const loadThread = useCallback(
    async (conversationId: number) => {
      setLoadingThread(true);
      try {
        setError(null);
        const res = await apiFetch<{ messages: DmMessage[] }>(
          `/api/dm/conversations/${conversationId}/messages`,
        );
        setMessages(res.messages ?? []);
        setConversations((prev) => {
          const next = prev.map((c) =>
            c.id === conversationId ? { ...c, unreadCount: 0 } : c,
          );
          const total = next.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
          onUnreadChange?.(total);
          return next;
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load thread');
      } finally {
        setLoadingThread(false);
      }
    },
    [onUnreadChange],
  );

  useEffect(() => {
    if (activeId == null) {
      setMessages([]);
      return;
    }
    void loadThread(activeId);
    const t = window.setInterval(() => void loadThread(activeId), 6000);
    return () => window.clearInterval(t);
  }, [activeId, loadThread]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const active = conversations.find((c) => c.id === activeId) ?? null;

  const people = useMemo(() => {
    const q = peopleQuery.trim().toLowerCase();
    return team
      .filter((m) => m.isActive && m.id !== currentUser.id && m.role !== 'client')
      .filter((m) => {
        if (!q) return true;
        return (
          (m.fullName || '').toLowerCase().includes(q) ||
          (m.email || '').toLowerCase().includes(q) ||
          (m.department || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [team, currentUser.id, peopleQuery]);

  const startConversation = async (userId: number) => {
    try {
      setError(null);
      const res = await apiFetch<{ conversationId: number; otherUser: Profile }>(
        '/api/dm/conversations',
        { method: 'POST', body: JSON.stringify({ userId }) },
      );
      setPeopleQuery('');
      await loadConversations();
      setActiveId(res.conversationId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start chat');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !draft.trim()) return;
    setSending(true);
    try {
      setError(null);
      const res = await apiFetch<{ message: DmMessage }>(
        `/api/dm/conversations/${activeId}/messages`,
        { method: 'POST', body: JSON.stringify({ body: draft.trim() }) },
      );
      setDraft('');
      setMessages((prev) => [...prev, res.message]);
      await loadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden min-h-[560px] flex flex-col lg:flex-row">
      <div className="w-full lg:w-80 border-b lg:border-b-0 lg:border-r border-stone-200/80 dark:border-slate-800 flex flex-col max-h-[40vh] lg:max-h-none">
        <div className="px-4 py-3 border-b border-stone-200/80 dark:border-slate-800">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[#C59436]" />
            Messages
          </h2>
          <div className="mt-2 relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={peopleQuery}
              onChange={(e) => setPeopleQuery(e.target.value)}
              placeholder="Message a teammate..."
              className="pl-8 text-xs min-h-[34px]"
            />
          </div>
          {peopleQuery.trim() && people.length > 0 && (
            <ul className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#0F141C]">
              {people.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => void startConversation(p.id)}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-stone-50 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-2"
                  >
                    <Avatar name={p.fullName || p.email} avatarUrl={p.avatarUrl} size="xs" />
                    <span className="truncate">{p.fullName || p.email}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {loadingList ? (
            <div className="p-6 flex justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-[#C59436]" />
            </div>
          ) : conversations.length === 0 ? (
            <p className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
              No conversations yet. Search for a teammate above to start a DM.
            </p>
          ) : (
            <ul>
              {conversations.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setActiveId(c.id)}
                    className={cn(
                      'w-full text-left px-4 py-3 border-b border-stone-100 dark:border-slate-800/80 hover:bg-stone-50 dark:hover:bg-slate-800/40 cursor-pointer',
                      activeId === c.id && 'bg-[#C59436]/8 dark:bg-[#C59436]/10',
                    )}
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar
                        name={c.otherUser.fullName || c.otherUser.email}
                        avatarUrl={c.otherUser.avatarUrl}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              'text-xs truncate',
                              c.unreadCount > 0
                                ? 'font-bold text-slate-900 dark:text-slate-50'
                                : 'font-semibold text-slate-900 dark:text-slate-100',
                            )}
                          >
                            {c.otherUser.fullName || c.otherUser.email}
                          </span>
                          {c.unreadCount > 0 && (
                            <span className="shrink-0 h-5 min-w-[20px] px-1.5 rounded-full bg-red-600 text-[10px] font-semibold text-white flex items-center justify-center">
                              {c.unreadCount > 9 ? '9+' : c.unreadCount}
                            </span>
                          )}
                        </div>
                        <p
                          className={cn(
                            'text-[11px] truncate',
                            c.unreadCount > 0
                              ? 'text-slate-700 dark:text-slate-200 font-medium'
                              : 'text-slate-500 dark:text-slate-400',
                          )}
                        >
                          {c.lastBody || 'No messages yet'}
                        </p>
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="flex-1 flex flex-col min-h-[320px]">
        {!active ? (
          <div className="flex-1 flex items-center justify-center p-8 text-center">
            <div>
              <MessageSquare className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">Select a conversation</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Or search for a teammate to start messaging.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="px-4 py-3 border-b border-stone-200/80 dark:border-slate-800 flex items-center gap-2.5">
              <Avatar
                name={active.otherUser.fullName || active.otherUser.email}
                avatarUrl={active.otherUser.avatarUrl}
                size="sm"
              />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {active.otherUser.fullName || active.otherUser.email}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                  {active.otherUser.role} · {active.otherUser.department}
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {error}
                </div>
              )}
              {loadingThread && messages.length === 0 ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-5 w-5 animate-spin text-[#C59436]" />
                </div>
              ) : messages.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-8">Say hello — send the first message.</p>
              ) : (
                messages.map((m) => {
                  const mine = m.senderId === currentUser.id;
                  return (
                    <div key={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                      <div
                        className={cn(
                          'max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed',
                          mine
                            ? 'bg-[#245C45] text-white rounded-br-md'
                            : 'bg-stone-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-md',
                        )}
                      >
                        <p className="whitespace-pre-wrap break-words">{m.body}</p>
                        <div
                          className={cn(
                            'mt-1 flex items-center gap-1 justify-end text-[10px] font-mono tabular-nums',
                            mine ? 'text-white/70' : 'text-slate-400',
                          )}
                        >
                          <span>{formatDateTime(m.createdAt)}</span>
                          {mine &&
                            (m.isRead ? (
                              <CheckCheck className="h-3 w-3 text-emerald-300" aria-label="Read" />
                            ) : (
                              <Check className="h-3 w-3 text-white/60" aria-label="Sent" />
                            ))}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            <form onSubmit={handleSend} className="p-3 border-t border-stone-200/80 dark:border-slate-800 flex gap-2">
              <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Type a message..."
                className="text-sm flex-1"
                maxLength={8000}
              />
              <Button type="submit" disabled={sending || !draft.trim()}>
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Send
              </Button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
