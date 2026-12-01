import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  FolderKanban,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { formatDateTime, formatShortDate, PROJECT_STATUS_META, cn } from '../../lib/utils';
import type { DashboardSummary, ExecutiveBrief, Profile } from '../../types/domain';
import { Avatar, Button } from '../ui/Primitives';
import { CompletionRing, PipelineDistributionBar } from '../ui/DataViz';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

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

  const [brief, setBrief] = useState<ExecutiveBrief | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);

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

  const handleGenerateBrief = async () => {
    setBriefLoading(true);
    setBriefError(null);
    try {
      const res = await apiFetch<{ brief: ExecutiveBrief }>('/api/ai/executive-brief', {
        method: 'POST',
      });
      setBrief(res.brief);
    } catch (err) {
      setBriefError(err instanceof Error ? err.message : 'Unable to generate brief');
    } finally {
      setBriefLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-24 rounded-2xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 rounded-2xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 rounded-2xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] animate-pulse" />
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#11161F] p-6 text-sm text-red-700 dark:text-red-400">
        {error ?? 'Unable to load company overview.'}
      </div>
    );
  }

  const { metrics, pipelineCounts, projectHealth, workload, recentActivity, upcomingMilestones } =
    summary;
  const maxWorkloadTasks = Math.max(1, ...workload.map((w) => w.openTasks));
  const firstName = (profile.fullName || profile.email).split(' ')[0];

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-6 sm:space-y-7"
    >
      {/* Executive Welcome & Portfolio Pipeline Summary */}
      <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <CompletionRing percentage={metrics.completionRate} size={68} strokeWidth={6} label="Done" />
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.08em] text-[#9E721F] dark:text-[#E0B153]">
                {profile.department} · {profile.role}
              </p>
              <h1 className="mt-0.5 font-display text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {getGreeting()}, {firstName}
              </h1>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {metrics.activeProjects} active {metrics.activeProjects === 1 ? 'project' : 'projects'}{' '}
                <span aria-hidden="true">·</span> {metrics.openTasks} open tasks{' '}
                {metrics.overdueTasks > 0 ? (
                  <span className="text-red-600 dark:text-red-400 font-medium">
                    · {metrics.overdueTasks} overdue
                  </span>
                ) : (
                  '· All schedules nominal'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="accent"
              disabled={briefLoading}
              onClick={handleGenerateBrief}
            >
              {briefLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Analyzing...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  {brief ? 'Refresh Brief' : 'Executive Brief'}
                </>
              )}
            </Button>
            {(profile.role === 'admin' || profile.role === 'manager') && (
              <Button size="sm" variant="secondary" onClick={onCreateProject}>
                <Plus className="h-3.5 w-3.5" />
                New Project
              </Button>
            )}
          </div>
        </div>

        {/* Live 5-Stage Pipeline Distribution */}
        <div className="pt-4 border-t border-stone-200/70 dark:border-slate-800/80">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Company Task Pipeline
            </span>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {metrics.completedTasks}/{metrics.totalTasks} completed
            </span>
          </div>
          <PipelineDistributionBar counts={pipelineCounts} />
        </div>
      </section>

      {/* SM3 Intelligence Executive Brief (on-demand live analysis) */}
      {(brief || briefError || briefLoading) && (
        <motion.section
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          aria-label="SM3 Executive Brief"
          className="sm3-card rounded-2xl border border-[#C59436]/40 dark:border-[#C59436]/35 bg-gradient-to-br from-[#FFFDF8] via-white to-stone-50/70 dark:from-[#16181E] dark:via-[#11161F] dark:to-[#11161F] p-5 sm:p-6"
        >
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#B88424] dark:text-[#E0B153]" />
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                SM3 Intelligence Brief
              </h2>
            </div>
            {brief && (
              <button
                type="button"
                onClick={handleGenerateBrief}
                disabled={briefLoading}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
              >
                <RefreshCw className={cn('h-3 w-3', briefLoading && 'animate-spin')} />
                <span className="font-mono text-[11px] tabular-nums">
                  {formatDateTime(brief.generatedAt)}
                </span>
              </button>
            )}
          </div>

          {briefError ? (
            <p className="text-xs text-red-700 dark:text-red-400">{briefError}</p>
          ) : briefLoading && !brief ? (
            <div className="space-y-2.5">
              <div className="h-5 w-2/3 rounded bg-stone-200/70 dark:bg-slate-800 animate-pulse" />
              <div className="h-16 rounded bg-stone-100 dark:bg-slate-800/70 animate-pulse" />
            </div>
          ) : brief ? (
            <div className="space-y-4">
              <p className="font-display text-base font-medium text-slate-900 dark:text-slate-100 leading-snug">
                {brief.headline}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-stone-200/70 dark:border-slate-800/80 text-xs">
                <div className="space-y-1.5">
                  <h3 className="font-semibold text-slate-800 dark:text-slate-200 uppercase tracking-wider text-[11px]">
                    Immediate Priorities
                  </h3>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                    {brief.priorities.map((p, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-[#C59436] font-mono">0{i + 1}</span>
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-1.5">
                  <h3 className="font-semibold text-slate-800 dark:text-slate-200 uppercase tracking-wider text-[11px]">
                    Schedule Risks
                  </h3>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                    {brief.risks.map((r, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-amber-600 dark:text-amber-400">•</span>
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-1.5">
                  <h3 className="font-semibold text-slate-800 dark:text-slate-200 uppercase tracking-wider text-[11px]">
                    Team Capacity Note
                  </h3>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {brief.workloadRecommendation}
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </motion.section>
      )}

      {/* KPI Metrics Row */}
      <section aria-label="Company KPIs" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Projects</p>
          <p className="mt-1.5 font-mono text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
            {metrics.activeProjects}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            Across departments
          </p>
        </div>

        <div className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Open Tasks</p>
          <p className="mt-1.5 font-mono text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
            {metrics.openTasks}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {metrics.totalTasks} total tracked
          </p>
        </div>

        <div className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5">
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

        <div className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5">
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
        <section className="xl:col-span-2 sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-4 border-b border-stone-200/80 dark:border-slate-800">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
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
              <div className="md:hidden divide-y divide-stone-100 dark:divide-slate-800">
                {projectHealth.map((proj) => {
                  const statusInfo = PROJECT_STATUS_META[proj.status];
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => onOpenProject(proj.id)}
                      className="w-full p-4 text-left space-y-2.5 active:bg-stone-50 dark:active:bg-slate-800/40 cursor-pointer"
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

                      <div className="h-1.5 w-full rounded-full bg-stone-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-[#C59436] rounded-full"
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
                    <tr className="border-b border-stone-200/80 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-5">Project</th>
                      <th className="py-2.5 px-4">Health</th>
                      <th className="py-2.5 px-4 text-right">Progress</th>
                      <th className="py-2.5 px-4 text-right">Overdue</th>
                      <th className="py-2.5 px-5 text-right">Target End</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-slate-800/80 text-sm">
                    {projectHealth.map((proj) => {
                      const statusInfo = PROJECT_STATUS_META[proj.status];
                      return (
                        <tr
                          key={proj.id}
                          onClick={() => onOpenProject(proj.id)}
                          className="hover:bg-stone-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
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
                              <div className="w-20 h-1.5 rounded-full bg-stone-100 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full bg-[#C59436] rounded-full"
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

        {/* Workload Distribution (Stacked bar: Urgent/High vs Standard) */}
        <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Team Workload
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Open assignments & high-priority load
              </p>
            </div>
            <div className="flex items-center gap-2.5 text-[10px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-[#C59436]" />
                Priority
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-slate-700 dark:bg-slate-400" />
                Normal
              </span>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            {workload.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No active team members.</p>
            ) : (
              workload.map((member) => {
                const totalPct = Math.round((member.openTasks / maxWorkloadTasks) * 100);
                const priorityShare =
                  member.openTasks > 0 ? Math.round((member.urgentOrHigh / member.openTasks) * 100) : 0;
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
                    <div className="h-2 w-full rounded-full bg-stone-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full flex rounded-full overflow-hidden"
                        style={{ width: `${totalPct}%` }}
                      >
                        {member.urgentOrHigh > 0 && (
                          <div
                            className={cn(
                              'h-full',
                              member.overdueTasks > 0 ? 'bg-red-500' : 'bg-[#C59436]',
                            )}
                            style={{ width: `${priorityShare}%` }}
                          />
                        )}
                        <div
                          className="h-full bg-slate-700 dark:bg-slate-400 flex-1"
                        />
                      </div>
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
        <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Milestones & Due Attention
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Key deliverables and overdue tasks
              </p>
            </div>
            <CalendarClock className="h-4 w-4 text-slate-400" />
          </div>

          <div className="mt-4 divide-y divide-stone-100 dark:divide-slate-800">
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
                    className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-stone-50 dark:hover:bg-slate-800/40 px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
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

        <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Recent Company Activity
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live audit stream of updates across projects
          </p>

          <div className="mt-4 divide-y divide-stone-100 dark:divide-slate-800">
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
    </motion.div>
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
