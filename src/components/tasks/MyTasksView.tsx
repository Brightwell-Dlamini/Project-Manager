import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, List } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { cn } from '../../lib/utils';
import type { Profile, TaskItem, TaskStatus } from '../../types/domain';
import { TaskListView } from '../views/TaskListView';
import { TaskCalendarView } from '../views/TaskCalendarView';

export function MyTasksView({
  team,
  onSelectTask,
  refreshSignal,
}: {
  team: Profile[];
  onSelectTask: (taskId: number) => void;
  refreshSignal: number;
}) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [mode, setMode] = useState<'list' | 'calendar'>('list');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    try {
      setError(null);
      const res = await apiFetch<{ tasks: TaskItem[] }>('/api/my-tasks');
      setTasks(res.tasks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load your tasks');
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

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Assigned to You
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Your active deliverables and deadlines across all company projects
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setMode('list')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer',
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
              'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer',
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

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
      ) : mode === 'list' ? (
        <TaskListView
          tasks={tasks}
          team={team}
          showProjectColumn
          onSelectTask={onSelectTask}
          onUpdateStatus={handleUpdateStatus}
        />
      ) : (
        <TaskCalendarView tasks={tasks} onSelectTask={onSelectTask} />
      )}
    </div>
  );
}
