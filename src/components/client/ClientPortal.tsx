import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  FolderKanban,
  Loader2,
  LogOut,
  Moon,
  Sun,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { cn, formatShortDate } from '../../lib/utils';
import type { Project, TaskItem, TaskStatus } from '../../types/domain';
import { useAuth } from '../../contexts/AuthContext';

const STATUS_LABEL: Record<TaskStatus, string> = {
  backlog: 'Backlog',
  todo: 'To do',
  in_progress: 'In progress',
  review: 'Review',
  done: 'Done',
};

const STATUS_ORDER: TaskStatus[] = ['in_progress', 'review', 'todo', 'backlog', 'done'];

export function ClientPortal() {
  const { profile, signOut } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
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

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [projRes, taskRes] = await Promise.all([
        apiFetch<{ projects: Project[] }>('/api/projects'),
        apiFetch<{ tasks: TaskItem[] }>('/api/my-tasks'),
      ]);
      const openProjects = projRes.projects.filter((p) => !p.isArchived);
      setProjects(openProjects);
      setTasks(taskRes.tasks ?? []);
      setActiveProjectId((prev) => prev ?? openProjects[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load your projects');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;
  const projectTasks = useMemo(() => {
    const list = activeProjectId
      ? tasks.filter((t) => t.projectId === activeProjectId)
      : tasks;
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
    return { total, done, active, pct: total ? Math.round((done / total) * 100) : 0 };
  }, [projectTasks]);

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
              Live progress on your projects — view only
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
              Ask your project manager to add you as a client on a project.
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
