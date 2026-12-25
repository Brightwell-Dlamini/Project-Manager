import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  FileText,
  FolderKanban,
  Loader2,
  LogOut,
  Moon,
  Receipt,
  Sun,
  Megaphone,
  Activity,
  Flag,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { cn, formatShortDate } from '../../lib/utils';
import type {
  Project,
  ProjectDocument,
  ProjectFinanceStrip,
  ProjectUpdate,
  TaskItem,
  TaskStatus,
} from '../../types/domain';
import { useAuth } from '../../contexts/AuthContext';

const STATUS_LABEL: Record<TaskStatus, string> = {
  backlog: 'Backlog',
  todo: 'To do',
  in_progress: 'In progress',
  review: 'Review',
  done: 'Done',
};

const STATUS_ORDER: TaskStatus[] = ['in_progress', 'review', 'todo', 'backlog', 'done'];

function money(cents: number, currency = 'SZL') {
  return `${currency} ${(cents / 100).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function relativeTime(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return formatShortDate(iso);
  const sec = Math.round((Date.now() - t) / 1000);
  if (sec < 60) return 'Just now';
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  if (sec < 86400 * 7) return `${Math.floor(sec / 86400)}d ago`;
  return formatShortDate(iso);
}

type ActivityItem = {
  id: string;
  kind: 'update' | 'milestone';
  title: string;
  body?: string;
  at: string;
};

export function ClientPortal() {
  const { profile, signOut } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [updates, setUpdates] = useState<ProjectUpdate[]>([]);
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [strip, setStrip] = useState<ProjectFinanceStrip | null>(null);
  const [loading, setLoading] = useState(true);
  const [projectLoading, setProjectLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<number | null>(null);
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('sm3-flow-theme') === 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    window.localStorage.setItem('sm3-flow-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const loadBase = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [projRes, taskRes] = await Promise.all([
        apiFetch<{ projects: Project[] }>('/api/projects'),
        apiFetch<{ tasks: TaskItem[] }>('/api/my-tasks'),
      ]);
      const openProjects = (projRes.projects ?? []).filter((p) => !p.isArchived);
      setProjects(openProjects);
      // Backend already filters clientVisible for clients on /api/my-tasks
      setTasks(taskRes.tasks ?? []);
      setActiveProjectId((prev) => prev ?? openProjects[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load your projects');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  const loadProjectExtras = useCallback(async (projectId: number) => {
    setProjectLoading(true);
    try {
      const [upd, docs, fin] = await Promise.all([
        apiFetch<{ updates: ProjectUpdate[] }>(`/api/projects/${projectId}/updates`),
        apiFetch<{ documents: ProjectDocument[] }>(`/api/projects/${projectId}/documents`),
        apiFetch<{ strip: ProjectFinanceStrip }>(`/api/projects/${projectId}/finance-strip`),
      ]);
      setUpdates(upd.updates ?? []);
      setDocuments(docs.documents ?? []);
      setStrip(fin.strip ?? null);
    } catch {
      setUpdates([]);
      setDocuments([]);
      setStrip(null);
    } finally {
      setProjectLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeProjectId) void loadProjectExtras(activeProjectId);
    else {
      setUpdates([]);
      setDocuments([]);
      setStrip(null);
    }
  }, [activeProjectId, loadProjectExtras]);

  // Light refresh while client is on the portal so activity feels live
  useEffect(() => {
    if (!activeProjectId) return;
    const t = window.setInterval(() => {
      void loadProjectExtras(activeProjectId);
      void loadBase();
    }, 45000);
    return () => window.clearInterval(t);
  }, [activeProjectId, loadProjectExtras, loadBase]);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;
  const projectTasks = useMemo(() => {
    const list = activeProjectId
      ? tasks.filter((t) => t.projectId === activeProjectId && t.clientVisible !== false)
      : tasks.filter((t) => t.clientVisible !== false);
    return [...list].sort(
      (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status),
    );
  }, [tasks, activeProjectId]);

  const stats = useMemo(() => {
    const total = projectTasks.length;
    const done = projectTasks.filter((t) => t.status === 'done').length;
    const active = projectTasks.filter(
      (t) => t.status === 'in_progress' || t.status === 'review',
    ).length;
    const milestones = projectTasks.filter((t) => t.isMilestone);
    const milestonesDone = milestones.filter((t) => t.status === 'done').length;
    return {
      total,
      done,
      active,
      pct: total ? Math.round((done / total) * 100) : 0,
      milestoneTotal: milestones.length,
      milestonesDone,
    };
  }, [projectTasks]);

  const activity = useMemo(() => {
    const items: ActivityItem[] = [];
    for (const u of updates) {
      if (u.isPublished === false) continue;
      items.push({
        id: `u-${u.id}`,
        kind: 'update',
        title: u.title,
        body: u.body || undefined,
        at: u.createdAt,
      });
    }
    for (const t of projectTasks) {
      if (t.isMilestone && t.status === 'done') {
        const at =
          (t as TaskItem & { completedAt?: string | null }).completedAt ||
          t.updatedAt ||
          t.dueDate ||
          t.createdAt;
        if (at) {
          items.push({
            id: `m-${t.id}`,
            kind: 'milestone',
            title: t.title,
            body: 'Milestone completed',
            at,
          });
        }
      }
    }
    return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  }, [updates, projectTasks]);

  return (
    <div className="min-h-screen bg-stone-50 dark:bg-[#0B0F14] text-slate-900 dark:text-slate-100">
      <header className="border-b border-stone-200/80 dark:border-slate-800 bg-white/80 dark:bg-[#11161F]/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9E721F]">
              Client portal
            </p>
            <h1 className="font-display text-lg font-semibold truncate">
              {profile?.fullName || profile?.email || 'Welcome'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Live progress, updates and shared documents — view only
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-stone-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300 px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-24 text-slate-400">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : projects.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 dark:border-slate-700 p-10 text-center">
            <FolderKanban className="h-8 w-8 mx-auto text-slate-400 mb-3" />
            <p className="font-medium">No projects linked yet</p>
            <p className="text-sm text-slate-500 mt-1">
              Ask your project manager to link your account to your organization and set that Client on the project.
            </p>
          </div>
        ) : (
          <>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActiveProjectId(p.id)}
                  className={cn(
                    'shrink-0 rounded-full px-4 py-2 text-xs font-semibold border cursor-pointer transition',
                    activeProjectId === p.id
                      ? 'bg-[#245C45] text-white border-[#245C45]'
                      : 'bg-white dark:bg-[#11161F] border-stone-200 dark:border-slate-700 text-slate-600 dark:text-slate-300',
                  )}
                >
                  {p.title}
                </button>
              ))}
            </div>

            {activeProject && (
              <section className="rounded-2xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-semibold">{activeProject.title}</h2>
                    {activeProject.description && (
                      <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
                        {activeProject.description}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-4 text-center">
                    <div>
                      <div className="text-lg font-semibold tabular-nums">{stats.pct}%</div>
                      <div className="text-[10px] uppercase tracking-wide text-slate-400">Complete</div>
                    </div>
                    <div>
                      <div className="text-lg font-semibold tabular-nums">{stats.active}</div>
                      <div className="text-[10px] uppercase tracking-wide text-slate-400">Active</div>
                    </div>
                    <div>
                      <div className="text-lg font-semibold tabular-nums">
                        {stats.milestonesDone}/{stats.milestoneTotal || '—'}
                      </div>
                      <div className="text-[10px] uppercase tracking-wide text-slate-400">Milestones</div>
                    </div>
                    <div>
                      <div className="text-lg font-semibold tabular-nums">{stats.total}</div>
                      <div className="text-[10px] uppercase tracking-wide text-slate-400">Tasks</div>
                    </div>
                  </div>
                </div>
                <div className="h-2 rounded-full bg-stone-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-[#245C45] transition-all" style={{ width: `${stats.pct}%` }} />
                </div>
              </section>
            )}

            {/* Live activity strip — highest visibility for client trust */}
            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Activity className="h-3.5 w-3.5" /> Recent activity
              </h3>
              {projectLoading && activity.length === 0 ? (
                <div className="text-sm text-slate-400 py-3 flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading…
                </div>
              ) : activity.length === 0 ? (
                <p className="text-sm text-slate-400 py-3 rounded-xl border border-dashed border-stone-200 dark:border-slate-700 px-4">
                  Activity appears here when the team publishes an update or completes a milestone.
                </p>
              ) : (
                <ul className="space-y-2">
                  {activity.map((a) => (
                    <li
                      key={a.id}
                      className="rounded-xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] px-4 py-3 flex gap-3"
                    >
                      <div className="mt-0.5 shrink-0">
                        {a.kind === 'milestone' ? (
                          <Flag className="h-4 w-4 text-violet-600" />
                        ) : (
                          <Megaphone className="h-4 w-4 text-[#9E721F]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="font-medium text-sm">{a.title}</p>
                          <span className="text-[11px] text-slate-400 font-mono shrink-0">
                            {relativeTime(a.at)}
                          </span>
                        </div>
                        {a.body && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">
                            {a.body}
                          </p>
                        )}
                        <p className="text-[10px] uppercase tracking-wide text-slate-400 mt-1.5 font-semibold">
                          {a.kind === 'milestone' ? 'Milestone' : 'Update'}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {strip && (strip.invoicedTotalCents > 0 || strip.paidTotalCents > 0) && (
              <section className="rounded-2xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Receipt className="h-4 w-4 text-emerald-700" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Billing snapshot
                  </h3>
                </div>
                <div className="grid grid-cols-3 gap-3 text-sm">
                  <div>
                    <p className="text-[10px] uppercase text-slate-400">Invoiced</p>
                    <p className="font-semibold tabular-nums">{money(strip.invoicedTotalCents, strip.currency)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-slate-400">Paid</p>
                    <p className="font-semibold tabular-nums text-emerald-700">{money(strip.paidTotalCents, strip.currency)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-slate-400">Outstanding</p>
                    <p className="font-semibold tabular-nums">{money(strip.outstandingCents, strip.currency)}</p>
                  </div>
                </div>
              </section>
            )}

            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Megaphone className="h-3.5 w-3.5" /> Project updates
              </h3>
              {projectLoading ? (
                <div className="text-sm text-slate-400 py-4 flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading…
                </div>
              ) : updates.length === 0 ? (
                <p className="text-sm text-slate-400 py-4">No published updates yet.</p>
              ) : (
                <ul className="space-y-2">
                  {updates.map((u) => (
                    <li
                      key={u.id}
                      className="rounded-xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] px-4 py-3"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="font-medium text-sm">{u.title}</p>
                        <span className="text-[11px] text-slate-400">{formatShortDate(u.createdAt)}</span>
                      </div>
                      {u.body && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 whitespace-pre-wrap">
                          {u.body}
                        </p>
                      )}
                      {u.author && (
                        <p className="text-[11px] text-slate-400 mt-2">
                          {u.author.fullName || u.author.email}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {documents.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5" /> Shared documents
                </h3>
                <ul className="space-y-2">
                  {documents.map((d) => (
                    <li
                      key={d.id}
                      className="rounded-xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-sm truncate">{d.title}</p>
                        <p className="text-[11px] text-slate-400">
                          {d.fileName} · {formatShortDate(d.createdAt)}
                        </p>
                      </div>
                      <span className="text-[10px] uppercase tracking-wide text-slate-400 shrink-0">
                        Shared
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Tasks & milestones
              </h3>
              {projectTasks.length === 0 ? (
                <p className="text-sm text-slate-400 py-8 text-center">
                  No shared tasks on this project yet.
                </p>
              ) : (
                <ul className="space-y-2">
                  {projectTasks.map((task) => (
                    <li
                      key={task.id}
                      className="rounded-xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] px-4 py-3 flex items-start gap-3"
                    >
                      {task.status === 'done' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                      ) : (
                        <Circle className="h-4 w-4 text-slate-300 mt-0.5 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              'font-medium text-sm',
                              task.status === 'done' && 'line-through text-slate-400',
                            )}
                          >
                            {task.title}
                          </span>
                          {task.isMilestone && (
                            <span className="text-[10px] font-bold uppercase tracking-wide text-[#9E721F] bg-[#FFF8EB] dark:bg-[#2A2110] px-1.5 py-0.5 rounded">
                              Milestone
                            </span>
                          )}
                        </div>
                        {task.description && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                            {task.description}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-3 mt-2 text-[11px] text-slate-400">
                          <span>{STATUS_LABEL[task.status]}</span>
                          {task.dueDate && <span>Due {formatShortDate(task.dueDate)}</span>}
                          {typeof task.subtaskCount === 'number' && task.subtaskCount > 0 && (
                            <span>
                              Subtasks {task.completedSubtaskCount ?? 0}/{task.subtaskCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
