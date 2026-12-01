import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Flag, Plus } from 'lucide-react';
import { formatShortDate, isTaskOverdue, PRIORITY_META, TASK_STATUS_LABEL, cn } from '../../lib/utils';
import type { TaskItem } from '../../types/domain';
import { Button } from '../ui/Primitives';
import { PrioritySignal } from '../ui/DataViz';

type CalendarMode = 'month' | 'week';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function toYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getMonday(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function TaskCalendarView({
  tasks,
  onSelectTask,
  onAddForDate,
}: {
  tasks: TaskItem[];
  onSelectTask: (taskId: number) => void;
  onAddForDate?: (dateStr: string) => void;
}) {
  const [mode, setMode] = useState<CalendarMode>('month');
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [selectedYmd, setSelectedYmd] = useState(() => toYmd(new Date()));

  const tasksByDate = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const task of tasks) {
      if (!task.dueDate) continue;
      const list = map.get(task.dueDate) ?? [];
      list.push(task);
      map.set(task.dueDate, list);
    }
    return map;
  }, [tasks]);

  const days = useMemo(() => {
    if (mode === 'week') {
      const start = getMonday(cursorDate);
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
      });
    }

    const firstOfMonth = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1);
    const gridStart = getMonday(firstOfMonth);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      return d;
    });
  }, [cursorDate, mode]);

  const navigate = (direction: -1 | 1) => {
    const next = new Date(cursorDate);
    if (mode === 'month') {
      next.setMonth(next.getMonth() + direction);
    } else {
      next.setDate(next.getDate() + direction * 7);
    }
    setCursorDate(next);
  };

  const todayYmd = toYmd(new Date());
  const headerLabel =
    mode === 'month'
      ? cursorDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      : `Week of ${days[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;

  const selectedDayTasks = tasksByDate.get(selectedYmd) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {headerLabel}
          </h3>
          <div className="flex items-center gap-1 ml-1">
            <Button size="sm" variant="secondary" onClick={() => navigate(-1)} aria-label="Previous">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const now = new Date();
                setCursorDate(now);
                setSelectedYmd(toYmd(now));
              }}
            >
              Today
            </Button>
            <Button size="sm" variant="secondary" onClick={() => navigate(1)} aria-label="Next">
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-slate-900 border border-stone-200/80 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setMode('month')}
            className={cn(
              'px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer min-h-[34px]',
              mode === 'month'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400',
            )}
          >
            Month
          </button>
          <button
            type="button"
            onClick={() => setMode('week')}
            className={cn(
              'px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer min-h-[34px]',
              mode === 'week'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400',
            )}
          >
            Week
          </button>
        </div>
      </div>

      <div className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
        <div className="grid grid-cols-7 border-b border-stone-200/80 dark:border-slate-800 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-2.5 px-1.5 sm:px-3 text-center sm:text-left">
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y divide-stone-100 dark:divide-slate-800">
          {days.map((date) => {
            const ymd = toYmd(date);
            const isCurrentMonth = date.getMonth() === cursorDate.getMonth();
            const isToday = ymd === todayYmd;
            const isSelected = ymd === selectedYmd;
            const dayTasks = tasksByDate.get(ymd) ?? [];

            return (
              <div
                key={ymd}
                onClick={() => setSelectedYmd(ymd)}
                className={cn(
                  'p-1.5 sm:p-2 flex flex-col gap-1 group cursor-pointer sm:cursor-default',
                  mode === 'week' ? 'min-h-[84px] sm:min-h-[260px]' : 'min-h-[54px] sm:min-h-[116px]',
                  !isCurrentMonth &&
                    mode === 'month' &&
                    'bg-stone-50/70 dark:bg-slate-950/40 text-slate-400',
                  isSelected && 'bg-[#C59436]/10 sm:bg-transparent',
                )}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={cn(
                      'font-mono text-xs tabular-nums',
                      isToday
                        ? 'px-1.5 py-0.5 rounded bg-[#C59436] text-white font-semibold'
                        : 'text-slate-600 dark:text-slate-400',
                    )}
                  >
                    {date.getDate()}
                  </span>
                  {onAddForDate && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddForDate(ymd);
                      }}
                      aria-label={`Add task on ${ymd}`}
                      className="hidden sm:inline-flex opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Mobile compact task count (< sm) */}
                {dayTasks.length > 0 && (
                  <div className="sm:hidden font-mono text-[10px] font-semibold text-[#9E721F] dark:text-[#E0B153] tabular-nums">
                    {dayTasks.length} {dayTasks.length === 1 ? 'task' : 'tasks'}
                  </div>
                )}

                {/* Desktop inline task cards (>= sm) */}
                <div className="hidden sm:block space-y-1 overflow-y-auto">
                  {dayTasks.map((task) => {
                    const overdue = isTaskOverdue(task.dueDate, task.status);
                    const priority = PRIORITY_META[task.priority];
                    return (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => onSelectTask(task.id)}
                        className={cn(
                          'w-full text-left px-2 py-1 rounded-md border text-[11px] leading-tight transition-colors cursor-pointer truncate flex items-center gap-1.5',
                          task.status === 'done'
                            ? 'border-stone-200 bg-stone-50 text-slate-400 line-through dark:border-slate-800 dark:bg-slate-800/40'
                            : overdue
                              ? 'border-red-200 bg-red-50/80 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300'
                              : 'border-stone-200/90 bg-stone-50/80 text-slate-800 hover:border-[#C59436] dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-200',
                        )}
                      >
                        {task.isMilestone && (
                          <Flag className="h-2.5 w-2.5 text-[#C59436] shrink-0" />
                        )}
                        <span className="truncate flex-1">{task.title}</span>
                        <span className={cn('text-[10px] shrink-0 font-mono', priority.textClass)}>
                          {priority.label[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Mobile Selected-Day Agenda (< sm) */}
      <div className="sm:hidden sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Schedule · {formatShortDate(selectedYmd)}
          </h4>
          {onAddForDate && (
            <Button size="sm" variant="secondary" onClick={() => onAddForDate(selectedYmd)}>
              <Plus className="h-3.5 w-3.5" />
              Add
            </Button>
          )}
        </div>

        {selectedDayTasks.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            No tasks scheduled for this date.
          </p>
        ) : (
          <div className="divide-y divide-stone-100 dark:divide-slate-800">
            {selectedDayTasks.map((task) => {
              const priority = PRIORITY_META[task.priority];
              return (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => onSelectTask(task.id)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {task.title}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                      <span>{TASK_STATUS_LABEL[task.status]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <PrioritySignal priority={task.priority} />
                        <span className={priority.textClass}>{priority.label}</span>
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
