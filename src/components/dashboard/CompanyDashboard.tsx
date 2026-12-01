import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  FolderKanban,
  Plus,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { formatDateTime, formatShortDate, PROJECT_STATUS_META, cn } from '../../lib/utils';
import type { DashboardSummary, Profile } from '../../types/domain';
import { Avatar, Button } from '../ui/Primitives';

export function CompanyDashboard({
  profile,
  onOpenProject,
  onOpenTask,
  onCreateProject,
  refreshSignal,
}: {
  profile: Profile;
  onOpenProject: (projectId: number) => void;
  onOpenTask: (projectId: number, taskId: number) => void;
  onCreateProject: () => void;
  refreshSignal: number;
}) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        setError(null);
        const data = await apiFetch<DashboardSummary>('/api/dashboard');
        if (active) setSummary(data);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load overview');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [refreshSignal]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-900 p-6 text-sm text-red-700 dark:text-red-400">
        {error ?? 'Unable to load company overview.'}
      </div>
    );
  }

  const { metrics, projectHealth, workload, recentActivity, upcomingMilestones } = summary;
  const maxWorkloadTasks = Math.max(1, ...workload.map((w) => w.openTasks));

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* KPI Metrics Row (2x2 on mobile, 4-col on desktop) */}
      <section aria-label="Company KPIs" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Projects</p>
          <p className="mt-1.5 font-mono text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
            {metrics.activeProjects}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            Across departments
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Open Tasks</p>
          <p className="mt-1.5 font-mono text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
            {metrics.openTasks}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {metrics.totalTasks} total tracked
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Overdue Tasks</p>
          <p
            className={cn(
              'mt-1.5 font-mono text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums',
              metrics.overdueTasks > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-900 dark:text-slate-100',
            )}
          >
            {metrics.overdueTasks}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            {metrics.overdueTasks > 0 ? 'Needs follow-up' : 'Deadlines nominal'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Completion Rate</p>
          <p className="mt-1.5 font-mono text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
            {metrics.completionRate}%
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {metrics.completedTasks} completed
          </p>
        </div>
      </section>

      {/* Main Analytical Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Project Health
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Completion progress and schedule status
              </p>
            </div>
            {(profile.role === 'admin' || profile.role === 'manager') && (
              <Button size="sm" variant="secondary" onClick={onCreateProject}>
                <Plus className="h-3.5 w-3.5" />
                New Project
              </Button>
            )}
          </div>

          {projectHealth.length === 0 ? (
            <div className="p-10 text-center">
              <FolderKanban className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
                No active projects yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {profile.role === 'member'
                  ? 'Projects assigned to you will appear here.'
                  : 'Create your first company project to begin tracking tasks and milestones.'}
              </p>
              {(profile.role === 'admin' || profile.role === 'manager') && (
                <div className="mt-4">
                  <Button size="sm" onClick={onCreateProject}>
                    <Plus className="h-3.5 w-3.5" />
                    Create Project
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Mobile Cards (< md) */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {projectHealth.map((proj) => {
                  const statusInfo = PROJECT_STATUS_META[proj.status];
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => onOpenProject(proj.id)}
                      className="w-full p-4 text-left space-y-2.5 active:bg-slate-50 dark:active:bg-slate-800/40 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {proj.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {proj.department} ·{' '}
                            <span className={statusInfo.textClass}>{statusInfo.label}</span>
                          </div>
                        </div>
                        <span className="font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                          {proj.completionRate}%
                        </span>
                      </div>

                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-blue-600 dark:bg-blue-500"
                          style={{ width: `${proj.completionRate}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          {proj.health === 'on_track'
                            ? 'On Track'
                            : proj.health === 'at_risk'
                              ? 'At Risk'
                              : 'Delayed'}
                          {proj.overdueTasks > 0 ? ` · ${proj.overdueTasks} overdue` : ''}
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatShortDate(proj.endDate)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Desktop Table (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-5">Project</th>
                      <th className="py-2.5 px-4">Health</th>
                      <th className="py-2.5 px-4 text-right">Progress</th>
                      <th className="py-2.5 px-4 text-right">Overdue</th>
                      <th className="py-2.5 px-5 text-right">Target End</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                    {projectHealth.map((proj) => {
                      const statusInfo = PROJECT_STATUS_META[proj.status];
                      return (
                        <tr
                          key={proj.id}
                          onClick={() => onOpenProject(proj.id)}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                        >
                          <td className="py-3 px-5">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {proj.title}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {proj.department} <span aria-hidden="true">·</span>{' '}
                              <span className={statusInfo.textClass}>{statusInfo.label}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">
                            {proj.health === 'on_track' && (
                              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                On Track
                              </span>
                            )}
                            {proj.health === 'at_risk' && (
                              <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                At Risk
                              </span>
                            )}
                            {proj.health === 'delayed' && (
                              <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Delayed
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center justify-end gap-2.5">
                              <div className="w-20 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full bg-blue-600 dark:bg-blue-500"
                                  style={{ width: `${proj.completionRate}%` }}
                                />
                              </div>
                              <span className="font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums w-9 text-right">
                                {proj.completionRate}%
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                            <span
                              className={
                                proj.overdueTasks > 0
                                  ? 'font-semibold text-red-600 dark:text-red-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }
                            >
                              {proj.overdueTasks}
                            </span>
                          </td>
                          <td className="py-3 px-5 text-right font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            {formatShortDate(proj.endDate)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        {/* Workload Distribution */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Team Workload
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Open assignments per active team member
          </p>

          <div className="mt-5 space-y-4">
            {workload.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No active team members.</p>
            ) : (
              workload.map((member) => {
                const widthPct = Math.round((member.openTasks / maxWorkloadTasks) * 100);
                return (
                  <div key={member.userId} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar name={member.fullName} avatarUrl={member.avatarUrl} size="xs" />
                        <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {member.fullName}
                        </span>
                      </div>
                      <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
                        {member.openTasks} open
                        {member.overdueTasks > 0 ? ` · ${member.overdueTasks} overdue` : ''}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={cn(
                          'h-full rounded-full',
                          member.overdueTasks > 0
                            ? 'bg-amber-500'
                            : 'bg-blue-600 dark:bg-blue-500',
                        )}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Milestones & Due Attention
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Key deliverables and overdue tasks
              </p>
            </div>
            <CalendarClock className="h-4 w-4 text-slate-400" />
          </div>

          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {upcomingMilestones.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No pending milestones or overdue deliverables.
              </p>
            ) : (
              upcomingMilestones.map((item) => {
                const today = new Date().toISOString().slice(0, 10);
                const overdue = Boolean(item.dueDate && item.dueDate < today);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenTask(item.projectId, item.id)}
                    className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.projectTitle}
                        {item.isMilestone ? ' · Milestone' : ''}
                        {item.assignee ? ` · ${item.assignee.fullName}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={cn(
                          'font-mono text-xs tabular-nums',
                          overdue
                            ? 'font-semibold text-red-600 dark:text-red-400'
                            : 'text-slate-500 dark:text-slate-400',
                        )}
                      >
                        {formatShortDate(item.dueDate)}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Recent Company Activity
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live audit stream of updates across projects
          </p>

          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {recentActivity.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Activity will appear as teammates create and update tasks.
              </p>
            ) : (
              recentActivity.map((log) => (
                <div key={log.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {log.actor?.fullName ?? 'System'}
                    </span>{' '}
                    <span className="text-slate-600 dark:text-slate-400">
                      {describeActivity(log.action, log.changes)}
                    </span>
                    {log.taskTitle && (
                      <span className="text-slate-900 dark:text-slate-200 font-medium">
                        {' '}
                        “{log.taskTitle}”
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                    {formatDateTime(log.createdAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function describeActivity(action: string, changes: Record<string, unknown>): string {
  switch (action) {
    case 'project.created':
      return 'created project';
    case 'project.archived':
      return 'archived project';
    case 'project.restored':
      return 'restored project';
    case 'project.status_changed':
      return 'updated project status';
    case 'task.created':
      return 'created task';
    case 'task.status_changed': {
      const s = changes.status as { to?: string } | undefined;
      return s?.to ? `moved task to ${s.to.replace('_', ' ')}` : 'changed task status';
    }
    case 'task.reassigned':
      return 'reassigned task';
    case 'task.due_date_changed':
      return 'updated due date on';
    case 'task.priority_changed':
      return 'updated priority on';
    case 'comment.added':
      return 'commented on';
    case 'attachment.added':
      return 'attached a file to';
    default:
      return 'updated';
  }
}
