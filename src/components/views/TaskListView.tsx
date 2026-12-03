import { useMemo, useState } from 'react';
import { ArrowUpDown, Check, ChevronRight, Flag, Search } from 'lucide-react';
import {
  formatShortDate,
  isTaskOverdue,
  PRIORITY_META,
  TASK_STATUS_LABEL,
  cn,
} from '../../lib/utils';
import type { Profile, TaskItem, TaskPriority, TaskStatus } from '../../types/domain';
import { Avatar, Input, Select } from '../ui/Primitives';
import { PrioritySignal } from '../ui/DataViz';

export type SortField = 'title' | 'status' | 'priority' | 'dueDate' | 'assignee';
type QuickView = 'all' | 'open' | 'overdue' | 'milestones';

const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const STATUS_RANK: Record<TaskStatus, number> = {
  backlog: 1,
  todo: 2,
  in_progress: 3,
  review: 4,
  done: 5,
};

export function TaskListView({
  tasks,
  team,
  showProjectColumn = false,
  onSelectTask,
  onUpdateStatus,
  onUpdatePriority,
  onUpdateAssignee,
  sortField: controlledSortField,
  sortAsc: controlledSortAsc,
  onSortChange,
}: {
  tasks: TaskItem[];
  team: Profile[];
  showProjectColumn?: boolean;
  onSelectTask: (taskId: number) => void;
  onUpdateStatus: (taskId: number, status: TaskStatus) => Promise<void>;
  onUpdatePriority?: (taskId: number, priority: TaskPriority) => Promise<void>;
  onUpdateAssignee?: (taskId: number, assigneeId: number | null) => Promise<void>;
  sortField?: SortField;
  sortAsc?: boolean;
  onSortChange?: (field: SortField, asc: boolean) => void;
}) {
  const [quickView, setQuickView] = useState<QuickView>('all');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [internalSortField, setInternalSortField] = useState<SortField>('dueDate');
  const [internalSortAsc, setInternalSortAsc] = useState(true);

  const sortField = controlledSortField ?? internalSortField;
  const sortAsc = controlledSortAsc ?? internalSortAsc;

  const setSort = (field: SortField, asc: boolean) => {
    if (onSortChange) {
      onSortChange(field, asc);
    } else {
      setInternalSortField(field);
      setInternalSortAsc(asc);
    }
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSort(field, !sortAsc);
    } else {
      setSort(field, field !== 'priority');
    }
  };

  const sortSelectValue =
    sortField === 'priority'
      ? sortAsc
        ? 'priority-asc'
        : 'priority-desc'
      : sortField === 'dueDate'
        ? sortAsc
          ? 'dueDate-asc'
          : 'dueDate-desc'
        : `${sortField}-${sortAsc ? 'asc' : 'desc'}`;

  const handleSortSelect = (value: string) => {
    const [field, dir] = value.split('-') as [SortField, 'asc' | 'desc'];
    setSort(field, dir === 'asc');
  };

  const filteredAndSorted = useMemo(() => {
    const filtered = tasks.filter((t) => {
      if (quickView === 'open' && t.status === 'done') return false;
      if (quickView === 'overdue' && !isTaskOverdue(t.dueDate, t.status)) return false;
      if (quickView === 'milestones' && !t.isMilestone) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (assigneeFilter === 'unassigned' && t.assigneeId !== null) return false;
      if (
        assigneeFilter !== 'all' &&
        assigneeFilter !== 'unassigned' &&
        t.assigneeId !== Number(assigneeFilter)
      ) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          t.title.toLowerCase().includes(q) ||
          t.tags.some((tag) => tag.toLowerCase().includes(q)) ||
          (t.projectTitle ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    return filtered.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'title') cmp = a.title.localeCompare(b.title);
      else if (sortField === 'status') cmp = STATUS_RANK[a.status] - STATUS_RANK[b.status];
      else if (sortField === 'priority') {
        cmp = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      } else if (sortField === 'assignee') {
        cmp = (a.assignee?.fullName ?? 'zzz').localeCompare(b.assignee?.fullName ?? 'zzz');
      } else {
        cmp = (a.dueDate ?? '9999-99-99').localeCompare(b.dueDate ?? '9999-99-99');
      }

      if (cmp !== 0) return sortAsc ? cmp : -cmp;

      // Consistent tie-breaker: due date ascending, then board position
      const dateCmp = (a.dueDate ?? '9999-99-99').localeCompare(b.dueDate ?? '9999-99-99');
      if (dateCmp !== 0) return dateCmp;
      return a.position - b.position;
    });
  }, [tasks, quickView, search, statusFilter, priorityFilter, assigneeFilter, sortField, sortAsc]);

  const quickTabs: Array<{ id: QuickView; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'open', label: 'Open' },
    { id: 'overdue', label: 'Overdue' },
    { id: 'milestones', label: 'Milestones' },
  ];

  return (
    <div className="space-y-4">
      {/* Quick View Tabs + Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-slate-900 border border-stone-200/80 dark:border-slate-800 overflow-x-auto w-fit">
          {quickTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setQuickView(tab.id)}
              className={cn(
                'px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                quickView === tab.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          Showing {filteredAndSorted.length} of {tasks.length} tasks
        </span>
      </div>

      {/* Filter & Sort Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="relative sm:col-span-2 lg:col-span-2">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by title, project, or tag..."
            className="pl-9"
          />
        </div>

        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All Statuses</option>
          <option value="backlog">Backlog</option>
          <option value="todo">To Do</option>
          <option value="in_progress">In Progress</option>
          <option value="review">Review</option>
          <option value="done">Done</option>
        </Select>

        <Select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
          <option value="all">All Priorities</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
          <option value="urgent">Urgent</option>
        </Select>

        <Select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)}>
          <option value="all">All Assignees</option>
          <option value="unassigned">Unassigned</option>
          {team
            .filter((m) => m.isActive)
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.fullName || m.email}
              </option>
            ))}
        </Select>

        <Select
          aria-label="Sort tasks"
          value={sortSelectValue}
          onChange={(e) => handleSortSelect(e.target.value)}
        >
          <option value="priority-desc">Sort: Priority (High → Low)</option>
          <option value="priority-asc">Sort: Priority (Low → High)</option>
          <option value="dueDate-asc">Sort: Due Date (Earliest)</option>
          <option value="dueDate-desc">Sort: Due Date (Latest)</option>
          <option value="status-asc">Sort: Status</option>
          <option value="title-asc">Sort: Title (A–Z)</option>
        </Select>
      </div>

      {/* Mobile Touch Card List (< md) */}
      <div className="md:hidden sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] divide-y divide-stone-100 dark:divide-slate-800">
        {filteredAndSorted.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No tasks match the active filters.
          </div>
        ) : (
          filteredAndSorted.map((task) => {
            const priority = PRIORITY_META[task.priority];
            const overdue = isTaskOverdue(task.dueDate, task.status);
            const isDone = task.status === 'done';
            return (
              <div
                key={task.id}
                onClick={() => onSelectTask(task.id)}
                className="p-3.5 space-y-2.5 active:bg-stone-50 dark:active:bg-slate-800/50 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onUpdateStatus(task.id, isDone ? 'todo' : 'done');
                      }}
                      aria-label={isDone ? `Reopen ${task.title}` : `Mark ${task.title} complete`}
                      className={cn(
                        'mt-0.5 h-5 w-5 rounded-full border flex items-center justify-center transition-colors shrink-0 cursor-pointer',
                        isDone
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-stone-300 dark:border-slate-600 text-transparent',
                      )}
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono tabular-nums">
                        <span>#{task.id}</span>
                        {showProjectColumn && task.projectTitle && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-sans truncate text-slate-500 dark:text-slate-400">
                              {task.projectTitle}
                            </span>
                          </>
                        )}
                        {task.isMilestone && (
                          <Flag className="h-3 w-3 text-[#C59436] shrink-0" />
                        )}
                      </div>
                      <div
                        className={cn(
                          'mt-0.5 text-sm font-medium',
                          isDone
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-slate-100',
                        )}
                      >
                        {task.title}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-slate-400 shrink-0 mt-1" />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pl-7">
                  <div
                    className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <PrioritySignal priority={task.priority} />
                      {onUpdatePriority ? (
                        <select
                          aria-label={`Priority for ${task.title}`}
                          value={task.priority}
                          onChange={(e) =>
                            void onUpdatePriority(task.id, e.target.value as TaskPriority)
                          }
                          className={cn(
                            'min-h-[32px] rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-xs font-medium cursor-pointer',
                            priority.textClass,
                          )}
                        >
                          <option value="high">High</option>
                          <option value="medium">Medium</option>
                          <option value="low">Low</option>
                          <option value="urgent">Urgent</option>
                        </select>
                      ) : (
                        <span className={cn('font-medium', priority.textClass)}>
                          {priority.label}
                        </span>
                      )}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={cn(
                        'font-mono tabular-nums',
                        overdue && 'font-semibold text-red-600 dark:text-red-400',
                      )}
                    >
                      {formatShortDate(task.dueDate)}
                    </span>
                  </div>

                  <div
                    className="flex items-center gap-2 flex-wrap justify-end"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {onUpdateAssignee ? (
                      <div className="flex items-center gap-1.5">
                        {task.assignee && (
                          <Avatar
                            name={task.assignee.fullName || task.assignee.email}
                            avatarUrl={task.assignee.avatarUrl}
                            size="xs"
                          />
                        )}
                        <select
                          aria-label={`Assignee for ${task.title}`}
                          value={task.assigneeId ?? ''}
                          onChange={(e) =>
                            void onUpdateAssignee(
                              task.id,
                              e.target.value ? Number(e.target.value) : null,
                            )
                          }
                          className="min-h-[36px] max-w-[140px] rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-800 dark:text-slate-200 cursor-pointer"
                        >
                          <option value="">Unassigned</option>
                          {team
                            .filter((m) => m.isActive || m.id === task.assigneeId)
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.fullName || m.email}
                              </option>
                            ))}
                        </select>
                      </div>
                    ) : (
                      task.assignee && (
                        <Avatar
                          name={task.assignee.fullName || task.assignee.email}
                          avatarUrl={task.assignee.avatarUrl}
                          size="xs"
                        />
                      )
                    )}
                    <select
                      aria-label={`Status for ${task.title}`}
                      value={task.status}
                      onChange={(e) =>
                        void onUpdateStatus(task.id, e.target.value as TaskStatus)
                      }
                      className="min-h-[36px] rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-800 dark:text-slate-200"
                    >
                      {(Object.keys(TASK_STATUS_LABEL) as TaskStatus[]).map((st) => (
                        <option key={st} value={st}>
                          {TASK_STATUS_LABEL[st]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Data Table (>= md) */}
      <div className="hidden md:block sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-stone-200/80 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('title')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    Task
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                {showProjectColumn && <th className="py-2.5 px-4">Project</th>}
                <th className="py-2.5 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('status')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    Status
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('priority')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    Priority
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('assignee')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    Assignee
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('dueDate')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    Due Date
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-slate-800/80 text-sm">
              {filteredAndSorted.length === 0 ? (
                <tr>
                  <td
                    colSpan={showProjectColumn ? 6 : 5}
                    className="py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    No tasks match the active filters.
                  </td>
                </tr>
              ) : (
                filteredAndSorted.map((task) => {
                  const priority = PRIORITY_META[task.priority];
                  const overdue = isTaskOverdue(task.dueDate, task.status);
                  const isDone = task.status === 'done';
                  return (
                    <tr
                      key={task.id}
                      onClick={() => onSelectTask(task.id)}
                      className="hover:bg-stone-50/80 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onUpdateStatus(task.id, isDone ? 'todo' : 'done');
                            }}
                            aria-label={isDone ? `Reopen ${task.title}` : `Mark ${task.title} complete`}
                            className={cn(
                              'h-4 w-4 rounded-full border flex items-center justify-center transition-colors shrink-0 cursor-pointer',
                              isDone
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-stone-300 dark:border-slate-600 text-transparent hover:border-[#C59436] hover:text-[#C59436]',
                            )}
                          >
                            <Check className="h-2.5 w-2.5" />
                          </button>
                          <span className="font-mono text-xs text-slate-400 tabular-nums shrink-0">
                            #{task.id}
                          </span>
                          <span
                            className={cn(
                              'font-medium',
                              isDone
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-900 dark:text-slate-100',
                            )}
                          >
                            {task.title}
                          </span>
                          {task.isMilestone && (
                            <Flag
                              className="h-3.5 w-3.5 text-[#C59436] shrink-0"
                              aria-label="Milestone"
                            />
                          )}
                        </div>
                        {(task.tags.length > 0 || (task.subtaskCount ?? 0) > 0) && (
                          <div className="mt-0.5 pl-6 text-xs text-slate-500 dark:text-slate-400 font-mono">
                            {(task.subtaskCount ?? 0) > 0 &&
                              `${task.completedSubtaskCount ?? 0}/${task.subtaskCount} subtasks`}
                            {(task.subtaskCount ?? 0) > 0 && task.tags.length > 0 ? ' · ' : ''}
                            <span className="font-sans">{task.tags.join(' · ')}</span>
                          </div>
                        )}
                      </td>

                      {showProjectColumn && (
                        <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {task.projectTitle}
                        </td>
                      )}

                      <td className="py-2.5 px-4" onClick={(e) => e.stopPropagation()}>
                        <select
                          aria-label={`Status for ${task.title}`}
                          value={task.status}
                          onChange={(e) =>
                            void onUpdateStatus(task.id, e.target.value as TaskStatus)
                          }
                          className="rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-800 dark:text-slate-200 cursor-pointer"
                        >
                          {(Object.keys(TASK_STATUS_LABEL) as TaskStatus[]).map((st) => (
                            <option key={st} value={st}>
                              {TASK_STATUS_LABEL[st]}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td
                        className="py-2.5 px-4 whitespace-nowrap"
                        onClick={(e) => {
                          if (onUpdatePriority) e.stopPropagation();
                        }}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <PrioritySignal priority={task.priority} />
                          {onUpdatePriority ? (
                            <select
                              aria-label={`Priority for ${task.title}`}
                              value={task.priority}
                              onChange={(e) =>
                                void onUpdatePriority(task.id, e.target.value as TaskPriority)
                              }
                              className={cn(
                                'rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-medium cursor-pointer',
                                priority.textClass,
                              )}
                            >
                              <option value="high">High</option>
                              <option value="medium">Medium</option>
                              <option value="low">Low</option>
                              <option value="urgent">Urgent</option>
                            </select>
                          ) : (
                            <span className={cn('text-xs font-medium', priority.textClass)}>
                              {priority.label}
                            </span>
                          )}
                        </span>
                      </td>

                      <td
                        className="py-2.5 px-4 whitespace-nowrap"
                        onClick={(e) => {
                          if (onUpdateAssignee) e.stopPropagation();
                        }}
                      >
                        {onUpdateAssignee ? (
                          <div className="flex items-center gap-2">
                            {task.assignee && (
                              <Avatar
                                name={task.assignee.fullName || task.assignee.email}
                                avatarUrl={task.assignee.avatarUrl}
                                size="xs"
                              />
                            )}
                            <select
                              aria-label={`Assignee for ${task.title}`}
                              value={task.assigneeId ?? ''}
                              onChange={(e) =>
                                void onUpdateAssignee(
                                  task.id,
                                  e.target.value ? Number(e.target.value) : null,
                                )
                              }
                              className="max-w-[170px] rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-800 dark:text-slate-200 cursor-pointer"
                            >
                              <option value="">Unassigned</option>
                              {team
                                .filter((m) => m.isActive || m.id === task.assigneeId)
                                .map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.fullName || m.email}
                                  </option>
                                ))}
                            </select>
                          </div>
                        ) : task.assignee ? (
                          <div className="flex items-center gap-2">
                            <Avatar
                              name={task.assignee.fullName || task.assignee.email}
                              avatarUrl={task.assignee.avatarUrl}
                              size="xs"
                            />
                            <span className="text-xs text-slate-700 dark:text-slate-300">
                              {task.assignee.fullName || task.assignee.email}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Unassigned</span>
                        )}
                      </td>

                      <td className="py-2.5 px-4 text-right whitespace-nowrap font-mono text-xs tabular-nums">
                        <span
                          className={cn(
                            overdue
                              ? 'font-semibold text-red-600 dark:text-red-400'
                              : 'text-slate-500 dark:text-slate-400',
                          )}
                        >
                          {formatShortDate(task.dueDate)}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
