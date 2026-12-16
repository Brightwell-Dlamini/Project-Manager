import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowDownWideNarrow,
  ArrowRight,
  ArrowUpNarrowWide,
  CalendarDays,
  List,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { cn, isTaskOverdue } from '../../lib/utils';
import type { MyFocusPlan, Profile, TaskItem, TaskPriority, TaskStatus } from '../../types/domain';
import { Button } from '../ui/Primitives';
import { CompletionRing } from '../ui/DataViz';
import { TaskListView, type SortField } from '../views/TaskListView';
import { TaskCalendarView } from '../views/TaskCalendarView';

export function MyTasksView({
  profile,
  team,
  onSelectTask,
  refreshSignal,
}: {
  profile: Profile;
  team: Profile[];
  onSelectTask: (taskId: number, projectId: number) => void;
  refreshSignal: number;
}) {
  const isLead = profile?.role === 'admin' || profile?.role === 'manager';
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [scope, setScope] = useState<'workspace' | 'assigned'>('assigned');
  const [mode, setMode] = useState<'list' | 'calendar'>('list');
  const [sortField, setSortField] = useState<SortField>('priority');
  const [sortAsc, setSortAsc] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [focusPlan, setFocusPlan] = useState<MyFocusPlan | null>(null);
  const [focusLoading, setFocusLoading] = useState(false);
  const [focusError, setFocusError] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    try {
      setError(null);
      const res = await apiFetch<{ tasks: TaskItem[]; scope?: 'workspace' | 'assigned' }>(
        '/api/my-tasks',
      );
      // Guard against a missing/undefined tasks array so list filters never crash
      setTasks(Array.isArray(res.tasks) ? res.tasks : []);
      setScope(res.scope === 'workspace' ? 'workspace' : 'assigned');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load your tasks');
      setTasks([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks, refreshSignal]);

  const handleUpdateStatus = async (taskId: number, status: TaskStatus) => {
    const previous = tasks;
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status } : t)));
    try {
      const res = await apiFetch<{ task: TaskItem }>(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? res.task : t)));
    } catch {
      setTasks(previous);
    }
  };

  const handleUpdatePriority = async (taskId: number, priority: TaskPriority) => {
    const previous = tasks;
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, priority } : t)));
    try {
      const res = await apiFetch<{ task: TaskItem }>(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ priority }),
      });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? res.task : t)));
    } catch {
      setTasks(previous);
    }
  };

  const handleUpdateAssignee = async (taskId: number, assigneeId: number | null) => {
    const previous = tasks;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              assigneeId,
              assignee: assigneeId
                ? team.find((m) => m.id === assigneeId) ?? t.assignee
                : undefined,
            }
          : t,
      ),
    );
    try {
      const res = await apiFetch<{ task: TaskItem }>(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ assigneeId }),
      });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? res.task : t)));
    } catch {
      setTasks(previous);
    }
  };

  const handleGenerateFocus = async () => {
    setFocusLoading(true);
    setFocusError(null);
    try {
      const res = await apiFetch<{ focus: MyFocusPlan }>('/api/ai/my-focus', {
        method: 'POST',
      });
      setFocusPlan(res.focus);
    } catch (err) {
      setFocusError(err instanceof Error ? err.message : 'Failed to generate focus plan');
    } finally {
      setFocusLoading(false);
    }
  };

  const stats = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const total = tasks.length;
    const done = tasks.filter((t) => t.status === 'done').length;
    const open = total - done;
    const highPriority = tasks.filter(
      (t) => t.status !== 'done' && (t.priority === 'high' || t.priority === 'urgent'),
    ).length;
    const overdue = tasks.filter((t) => isTaskOverdue(t.dueDate, t.status)).length;
    const dueToday = tasks.filter((t) => t.status !== 'done' && t.dueDate === today).length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, open, highPriority, overdue, dueToday, pct };
  }, [tasks]);

  const calendarTasks = useMemo(() => {
    const rank: Record<TaskPriority, number> = { urgent: 4, high: 3, medium: 2, low: 1 };
    if (sortField !== 'priority') return tasks;
    return [...tasks].sort((a, b) => {
      const cmp = (rank[a.priority] ?? 0) - (rank[b.priority] ?? 0);
      if (cmp !== 0) return sortAsc ? cmp : -cmp;
      return (a.dueDate ?? '9999-99-99').localeCompare(b.dueDate ?? '9999-99-99');
    });
  }, [tasks, sortField, sortAsc]);

  const togglePrioritySort = () => {
    if (sortField === 'priority') {
      setSortAsc((prev) => !prev);
    } else {
      setSortField('priority');
      setSortAsc(false);
    }
  };

  const selectTask = (taskId: number) => {
    const t = tasks.find((x) => x.id === taskId);
    if (t) onSelectTask(t.id, t.projectId);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <CompletionRing percentage={stats.pct} size={58} strokeWidth={5} label="Done" />
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              {scope === 'workspace' ? 'All workspace tasks' : 'Assigned to you'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {isLead && scope === 'workspace'
                ? 'Admin/manager view · reassign from the Assignee column · '
                : null}
              {stats.open} open · {stats.highPriority} high priority · {stats.dueToday} due today
              {stats.overdue > 0 ? (
                <span className="text-red-600 dark:text-red-400 font-semibold">
                  {' '}
                  · {stats.overdue} overdue
                </span>
              ) : null}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={togglePrioritySort}
            className={cn(
              'inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer',
              sortField === 'priority'
                ? 'border-[#C59436]/60 bg-[#C59436]/10 text-[#9E721F] dark:text-[#E0B153]'
                : 'border-stone-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800',
            )}
          >
            {sortField === 'priority' && sortAsc ? (
              <ArrowUpNarrowWide className="h-3.5 w-3.5" />
            ) : (
              <ArrowDownWideNarrow className="h-3.5 w-3.5" />
            )}
            <span>
              {sortField === 'priority'
                ? sortAsc
                  ? 'Priority: Low → High'
                  : 'Priority: High → Low'
                : 'Reorder by Priority'}
            </span>
          </button>

          <Button
            size="sm"
            variant="accent"
            disabled={focusLoading || loading}
            onClick={handleGenerateFocus}
          >
            {focusLoading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Prioritizing...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                {focusPlan ? 'Refresh Focus' : 'Daily Focus Plan'}
              </>
            )}
          </Button>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-slate-900 border border-stone-200/80 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setMode('list')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer',
                mode === 'list'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400',
              )}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setMode('calendar')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer',
                mode === 'calendar'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400',
              )}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Calendar
            </button>
          </div>
        </div>
      </section>

      {(focusPlan || focusError) && (
        <motion.section
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="sm3-card rounded-2xl border border-[#C59436]/40 bg-gradient-to-br from-[#FFFDF8] to-white dark:from-[#16181E] dark:to-[#11161F] p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#B88424] dark:text-[#E0B153]" />
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recommended Focus Sequence
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setFocusPlan(null)}
              className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              Dismiss
            </button>
          </div>

          {focusError ? (
            <p className="text-xs text-red-700 dark:text-red-400">{focusError}</p>
          ) : focusPlan ? (
            <>
              <p className="text-sm text-slate-700 dark:text-slate-300">{focusPlan.summary}</p>
              {focusPlan.focusSequence.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                  {focusPlan.focusSequence.map((item, idx) => (
                    <button
                      key={item.taskId}
                      type="button"
                      onClick={() => selectTask(item.taskId)}
                      className="rounded-xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-3.5 text-left hover:border-[#C59436] transition-colors cursor-pointer flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#9E721F] dark:text-[#E0B153]">
                          <span>STEP 0{idx + 1}</span>
                          <span>#{item.taskId}</span>
                        </div>
                        <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">
                          {item.title}
                        </div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                          {item.reason}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Open task
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {focusPlan.watchout && (
                <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                  {focusPlan.watchout}
                </p>
              )}
            </>
          ) : null}
        </motion.section>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-64 rounded-2xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] animate-pulse" />
      ) : mode === 'list' ? (
        <TaskListView
          tasks={tasks}
          team={team}
          showProjectColumn
          onSelectTask={selectTask}
          onUpdateStatus={handleUpdateStatus}
          onUpdatePriority={handleUpdatePriority}
          onUpdateAssignee={isLead ? handleUpdateAssignee : undefined}
          sortField={sortField}
          sortAsc={sortAsc}
          onSortChange={(field, asc) => {
            setSortField(field);
            setSortAsc(asc);
          }}
        />
      ) : (
        <TaskCalendarView tasks={calendarTasks} onSelectTask={selectTask} />
      )}
    </motion.div>
  );
}
