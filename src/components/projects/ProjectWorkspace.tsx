import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Kanban,
  List,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
  ClipboardList,
  Download,
  BarChart3,
  LayoutDashboard,
} from 'lucide-react';
import { apiDownload, apiFetch } from '../../lib/api';
import { formatShortDate, PROJECT_STATUS_META, cn } from '../../lib/utils';
import type { Profile, Project, TaskItem, TaskPriority, TaskStatus } from '../../types/domain';
import { Avatar, Button, Input, Select } from '../ui/Primitives';
import { CompletionRing, PipelineDistributionBar } from '../ui/DataViz';
import { KanbanBoard } from '../views/KanbanBoard';
import { TaskListView } from '../views/TaskListView';
import { TaskCalendarView } from '../views/TaskCalendarView';
import { TaskFormModal } from '../tasks/TaskFormModal';
import { ProjectMembersModal } from './ProjectMembersModal';
import { AIPlanModal } from './AIPlanModal';
import { ProjectCommercialStrip } from './ProjectCommercialStrip';
import { ProjectDeliveryPanel } from './ProjectDeliveryPanel';
import { ProjectReportsPanel } from './ProjectReportsPanel';
import { ProjectCommandCenter } from './ProjectCommandCenter';

type ProjectViewTab = 'overview' | 'board' | 'list' | 'calendar' | 'delivery' | 'reports';

export function ProjectWorkspace({
  projectId,
  currentUser,
  team,
  onSelectTask,
  onEditProject,
  incomingTaskEvent,
  onProjectUpdated,
}: {
  projectId: number;
  currentUser: Profile;
  team: Profile[];
  onSelectTask: (taskId: number) => void;
  onEditProject: (project: Project) => void;
  incomingTaskEvent: {
    type: 'created' | 'updated' | 'deleted' | 'project_updated';
    task?: TaskItem;
    taskId?: number;
    seq: number;
  } | null;
  onProjectUpdated: () => void;
}) {
  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [viewTab, setViewTab] = useState<ProjectViewTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [quickSearch, setQuickSearch] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [createStatus, setCreateStatus] = useState<TaskStatus>('todo');
  const [createDueDate, setCreateDueDate] = useState('');
  const [membersOpen, setMembersOpen] = useState(false);
  const [aiPlanOpen, setAiPlanOpen] = useState(false);

  const loadWorkspace = useCallback(async () => {
    try {
      setError(null);
      const [projRes, taskRes] = await Promise.all([
        apiFetch<{ project: Project }>(`/api/projects/${projectId}`),
        apiFetch<{ tasks: TaskItem[] }>(`/api/projects/${projectId}/tasks`),
      ]);
      setProject(projRes.project);
      setTasks(taskRes.tasks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load project');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    setLoading(true);
    setQuickSearch('');
    setAssigneeFilter('all');
    setPriorityFilter('all');
    setViewTab('overview');
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (!incomingTaskEvent) return;
    if (incomingTaskEvent.type === 'created' && incomingTaskEvent.task) {
      const t = incomingTaskEvent.task;
      setTasks((prev) => (prev.some((x) => x.id === t.id) ? prev : [...prev, t]));
    } else if (incomingTaskEvent.type === 'updated' && incomingTaskEvent.task) {
      const t = incomingTaskEvent.task;
      setTasks((prev) => prev.map((x) => (x.id === t.id ? t : x)));
    } else if (incomingTaskEvent.type === 'deleted' && incomingTaskEvent.taskId) {
      setTasks((prev) => prev.filter((x) => x.id !== incomingTaskEvent.taskId));
    } else if (incomingTaskEvent.type === 'project_updated') {
      void loadWorkspace();
    }
  }, [incomingTaskEvent, loadWorkspace]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (assigneeFilter === 'unassigned' && t.assigneeId !== null) return false;
      if (
        assigneeFilter !== 'all' &&
        assigneeFilter !== 'unassigned' &&
        t.assigneeId !== Number(assigneeFilter)
      ) {
        return false;
      }
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (quickSearch.trim()) {
        const q = quickSearch.trim().toLowerCase();
        return (
          t.title.toLowerCase().includes(q) ||
          t.tags.some((tag) => tag.toLowerCase().includes(q)) ||
          (t.assignee?.fullName ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [tasks, quickSearch, assigneeFilter, priorityFilter]);

  const hasActiveFilters =
    Boolean(quickSearch.trim()) || assigneeFilter !== 'all' || priorityFilter !== 'all';

  const pipelineCounts = useMemo(() => {
    const counts: Record<TaskStatus, number> = {
      backlog: 0,
      todo: 0,
      in_progress: 0,
      review: 0,
      done: 0,
    };
    for (const t of tasks) {
      counts[t.status] = (counts[t.status] ?? 0) + 1;
    }
    return counts;
  }, [tasks]);

  const completionPct =
    tasks.length > 0 ? Math.round((pipelineCounts.done / tasks.length) * 100) : 0;

  const handleMoveTask = async (
    taskId: number,
    nextStatus: TaskStatus,
    nextPosition: number,
  ) => {
    const previous = tasks;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, status: nextStatus, position: nextPosition } : t,
      ),
    );
    try {
      const res = await apiFetch<{ task: TaskItem }>(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, position: nextPosition }),
      });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? res.task : t)));
    } catch (err) {
      setTasks(previous);
      setError(err instanceof Error ? err.message : 'Failed to move task');
    }
  };

  const handleStatusChange = async (taskId: number, status: TaskStatus) => {
    const previous = tasks;
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status } : t)));
    try {
      const res = await apiFetch<{ task: TaskItem }>(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? res.task : t)));
    } catch (err) {
      setTasks(previous);
      setError(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const handlePriorityChange = async (taskId: number, priority: TaskPriority) => {
    const previous = tasks;
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, priority } : t)));
    try {
      const res = await apiFetch<{ task: TaskItem }>(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ priority }),
      });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? res.task : t)));
    } catch (err) {
      setTasks(previous);
      setError(err instanceof Error ? err.message : 'Failed to update priority');
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-2xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] animate-pulse" />
        <div className="h-96 rounded-2xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] animate-pulse" />
      </div>
    );
  }

  if (error && !project) {
    return (
      <div className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#11161F] p-6 text-sm text-red-700 dark:text-red-400">
        {error}
      </div>
    );
  }

  if (!project) return null;

  const today = new Date().toISOString().slice(0, 10);
  const attentionCount = tasks.filter(
    (t) => t.status !== 'done' && (t.isBlocked || (t.dueDate && t.dueDate < today)),
  ).length;

  const canManage = currentUser.role === 'admin' || currentUser.role === 'manager';
  const canExport = currentUser.role !== 'client';
  const statusMeta = PROJECT_STATUS_META[project.status];

  const handleExportTasksCsv = async () => {
    try {
      setError(null);
      const safe = project.title.replace(/[^\w\-]+/g, '-').slice(0, 40) || `project-${project.id}`;
      await apiDownload(`/api/projects/${project.id}/tasks.csv`, `${safe}-tasks.csv`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed');
    }
  };

  const tabBtn = (
    id: ProjectViewTab,
    label: string,
    Icon: typeof LayoutDashboard,
    badge?: number,
  ) => (
    <button
      type="button"
      onClick={() => setViewTab(id)}
      className={cn(
        'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer shrink-0',
        viewTab === id
          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
      {badge != null && badge > 0 && (
        <span className="ml-0.5 h-4 min-w-[16px] px-1 rounded-full bg-amber-600 text-[9px] font-bold text-white flex items-center justify-center tabular-nums">
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </button>
  );

  return (
    <div className="space-y-5">
      <div className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <CompletionRing percentage={completionPct} size={56} strokeWidth={5} />
            <div className="min-w-0">
              <div className="flex items-center gap-3 flex-wrap">
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {project.title}
                </h2>
                {project.isArchived && (
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400">Archived</span>
                )}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                <span>{project.department}</span>
                <span aria-hidden="true"> · </span>
                <span className={statusMeta.textClass}>{statusMeta.label}</span>
                {(project.startDate || project.endDate) && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">
                      {formatShortDate(project.startDate)} – {formatShortDate(project.endDate)}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex -space-x-1.5 mr-1">
              {(project.members ?? []).slice(0, 6).map((m) => (
                <Avatar
                  key={m.id}
                  name={m.user?.fullName || m.user?.email || 'Member'}
                  avatarUrl={m.user?.avatarUrl}
                  size="sm"
                />
              ))}
            </div>

            {canManage && (
              <>
                <Button size="sm" variant="accent" onClick={() => setAiPlanOpen(true)}>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Smart Plan</span>
                  <span className="sm:hidden">AI</span>
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setMembersOpen(true)}>
                  <Users className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Team ({project.members?.length ?? 0})</span>
                  <span className="sm:hidden">{project.members?.length ?? 0}</span>
                </Button>
                <Button size="sm" variant="secondary" onClick={() => onEditProject(project)}>
                  <Pencil className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Edit</span>
                </Button>
              </>
            )}

            {canExport && (
              <Button size="sm" variant="secondary" onClick={() => void handleExportTasksCsv()}>
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Export</span>
              </Button>
            )}

            <Button
              size="sm"
              onClick={() => {
                setCreateStatus('todo');
                setCreateDueDate('');
                setCreateOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New Task</span>
              <span className="sm:hidden">Task</span>
            </Button>
          </div>
        </div>

        {project.description && (
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl leading-relaxed">
            {project.description}
          </p>
        )}

        {viewTab !== 'overview' && <PipelineDistributionBar counts={pipelineCounts} compact />}

        {viewTab !== 'overview' && <ProjectCommercialStrip project={project} />}

        <div className="pt-3 border-t border-stone-200/70 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center justify-between gap-3 min-w-0">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-slate-800/80 overflow-x-auto max-w-full">
              {tabBtn('overview', 'Overview', LayoutDashboard, attentionCount)}
              {tabBtn('board', 'Board', Kanban)}
              {tabBtn('list', 'List', List)}
              {tabBtn('calendar', 'Calendar', CalendarDays)}
              {tabBtn('delivery', 'Delivery', ClipboardList)}
              {tabBtn('reports', 'Reports', BarChart3)}
            </div>

            <span className="lg:hidden font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
              {filteredTasks.length}/{tasks.length}
            </span>
          </div>

          {(viewTab === 'board' || viewTab === 'calendar') && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-48 min-w-[8rem]">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  value={quickSearch}
                  onChange={(e) => setQuickSearch(e.target.value)}
                  placeholder="Filter..."
                  className="pl-8 min-h-[36px] sm:min-h-[34px] text-xs"
                />
              </div>
              <Select
                value={assigneeFilter}
                onChange={(e) => setAssigneeFilter(e.target.value)}
                className="w-auto min-h-[36px] sm:min-h-[34px] text-xs py-1"
              >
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
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="w-auto min-h-[36px] sm:min-h-[34px] text-xs py-1"
              >
                <option value="all">All Priorities</option>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </Select>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickSearch('');
                    setAssigneeFilter('all');
                    setPriorityFilter('all');
                  }}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 px-2 py-1 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {viewTab === 'overview' && (
        <ProjectCommandCenter
          project={project}
          tasks={tasks}
          team={team}
          onSelectTask={onSelectTask}
          onOpenDelivery={() => setViewTab('delivery')}
          onOpenBoard={() => setViewTab('board')}
        />
      )}

      {viewTab === 'board' && (
        <KanbanBoard
          tasks={filteredTasks}
          onMoveTask={handleMoveTask}
          onToggleDone={(task) =>
            void handleStatusChange(task.id, task.status === 'done' ? 'todo' : 'done')
          }
          onSelectTask={onSelectTask}
          onQuickAdd={(status) => {
            setCreateStatus(status);
            setCreateDueDate('');
            setCreateOpen(true);
          }}
        />
      )}

      {viewTab === 'list' && (
        <TaskListView
          tasks={tasks}
          team={team}
          onSelectTask={onSelectTask}
          onUpdateStatus={handleStatusChange}
          onUpdatePriority={handlePriorityChange}
        />
      )}

      {viewTab === 'calendar' && (
        <TaskCalendarView
          tasks={filteredTasks}
          onSelectTask={onSelectTask}
          onAddForDate={(dateStr) => {
            setCreateStatus('todo');
            setCreateDueDate(dateStr);
            setCreateOpen(true);
          }}
        />
      )}

      {viewTab === 'delivery' && (
        <ProjectDeliveryPanel projectId={project.id} currentUser={currentUser} team={team} />
      )}

      {viewTab === 'reports' && (
        <ProjectReportsPanel
          projectId={project.id}
          projectTitle={project.title}
          tasks={tasks}
          canExport={canExport}
        />
      )}

      <TaskFormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        projectId={project.id}
        team={team}
        defaultStatus={createStatus}
        defaultDueDate={createDueDate}
        onCreated={(created) => {
          setTasks((prev) => (prev.some((t) => t.id === created.id) ? prev : [...prev, created]));
        }}
      />

      <ProjectMembersModal
        open={membersOpen}
        onClose={() => setMembersOpen(false)}
        project={project}
        team={team}
        onUpdated={(updated) => {
          setProject(updated);
          onProjectUpdated();
        }}
      />

      <AIPlanModal
        open={aiPlanOpen}
        onClose={() => setAiPlanOpen(false)}
        project={project}
        onTasksCommitted={(created) => {
          setTasks((prev) => {
            const ids = new Set(prev.map((t) => t.id));
            return [...prev, ...created.filter((t) => !ids.has(t.id))];
          });
          onProjectUpdated();
        }}
      />
    </div>
  );
}
