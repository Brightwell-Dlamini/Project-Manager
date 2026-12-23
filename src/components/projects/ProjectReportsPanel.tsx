import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Flag,
  Loader2,
  OctagonAlert,
} from 'lucide-react';
import { apiDownload, apiFetch } from '../../lib/api';
import { cn, formatShortDate } from '../../lib/utils';
import type { ProjectDeliverySummary, TaskItem, TaskStatus } from '../../types/domain';
import { Button } from '../ui/Primitives';
import { CompletionRing, PipelineDistributionBar } from '../ui/DataViz';

const STATUS_LABEL: Record<TaskStatus, string> = {
  backlog: 'Backlog',
  todo: 'To Do',
  in_progress: 'In Progress',
  review: 'Review',
  done: 'Done',
};

export function ProjectReportsPanel({
  projectId,
  projectTitle,
  tasks,
  canExport,
}: {
  projectId: number;
  projectTitle: string;
  tasks: TaskItem[];
  canExport: boolean;
}) {
  const [summary, setSummary] = useState<ProjectDeliverySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await apiFetch<{ summary: ProjectDeliverySummary }>(
        `/api/projects/${projectId}/delivery-summary`,
      );
      setSummary(res.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load report');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const pipelineCounts = useMemo(() => {
    const counts: Record<TaskStatus, number> = {
      backlog: 0,
      todo: 0,
      in_progress: 0,
      review: 0,
      done: 0,
    };
    for (const t of tasks) counts[t.status] = (counts[t.status] ?? 0) + 1;
    return counts;
  }, [tasks]);

  const byAssignee = useMemo(() => {
    const map = new Map<string, { name: string; open: number; done: number; overdue: number }>();
    const today = new Date().toISOString().slice(0, 10);
    for (const t of tasks) {
      const key = t.assigneeId != null ? String(t.assigneeId) : 'none';
      const name = t.assignee?.fullName || t.assignee?.email || 'Unassigned';
      if (!map.has(key)) map.set(key, { name, open: 0, done: 0, overdue: 0 });
      const row = map.get(key)!;
      if (t.status === 'done') row.done += 1;
      else {
        row.open += 1;
        if (t.dueDate && t.dueDate < today) row.overdue += 1;
      }
    }
    return [...map.values()].sort((a, b) => b.open - a.open || a.name.localeCompare(b.name));
  }, [tasks]);

  const milestones = useMemo(
    () => tasks.filter((t) => t.isMilestone).sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')),
    [tasks],
  );

  const handleExportTasks = async () => {
    setExporting(true);
    setError(null);
    try {
      const safe = projectTitle.replace(/[^\w\-]+/g, '-').slice(0, 40) || `project-${projectId}`;
      await apiDownload(
        `/api/projects/${projectId}/tasks.csv`,
        `${safe}-tasks.csv`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const handleExportAssigneeSummary = () => {
    const rows = [
      ['Assignee', 'Open', 'Done', 'Overdue'],
      ...byAssignee.map((r) => [r.name, String(r.open), String(r.done), String(r.overdue)]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `project-${projectId}-workload.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-10 flex justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#C59436]" />
      </div>
    );
  }

  const s = summary;

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <CompletionRing percentage={s?.completionRate ?? 0} size={56} strokeWidth={5} />
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Project report
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Delivery snapshot and exports for {projectTitle}
              </p>
            </div>
          </div>
          {canExport && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" disabled={exporting} onClick={() => void handleExportTasks()}>
                {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                Tasks CSV
              </Button>
              <Button size="sm" variant="secondary" onClick={handleExportAssigneeSummary}>
                <Download className="h-3.5 w-3.5" />
                Workload CSV
              </Button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Kpi label="Open tasks" value={s?.openTasks ?? tasks.filter((t) => t.status !== 'done').length} />
          <Kpi
            label="Overdue"
            value={s?.overdueTasks ?? 0}
            danger={(s?.overdueTasks ?? 0) > 0}
          />
          <Kpi label="Blocked" value={s?.blockedTasks ?? 0} warn={(s?.blockedTasks ?? 0) > 0} />
          <Kpi
            label="Milestones"
            value={`${s?.milestoneDone ?? 0}/${s?.milestoneTotal ?? milestones.length}`}
          />
        </div>

        <div className="pt-2">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-2">Pipeline</p>
          <PipelineDistributionBar counts={pipelineCounts} />
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            {(Object.keys(STATUS_LABEL) as TaskStatus[]).map((st) => (
              <span key={st} className="font-mono tabular-nums">
                {STATUS_LABEL[st]}: {pipelineCounts[st]}
              </span>
            ))}
          </div>
        </div>

        {(s?.openRisks ?? 0) > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200/80 dark:border-amber-900/40 bg-amber-50/50 dark:bg-amber-950/20 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {s!.openRisks} open risk{s!.openRisks === 1 ? '' : 's'}
            {(s!.criticalRisks ?? 0) > 0 ? ` · ${s!.criticalRisks} critical` : ''}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
          <div className="px-4 py-3 border-b border-stone-200/80 dark:border-slate-800">
            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">Workload by assignee</h4>
          </div>
          {byAssignee.length === 0 ? (
            <p className="p-4 text-xs text-slate-400">No tasks yet.</p>
          ) : (
            <ul className="divide-y divide-stone-100 dark:divide-slate-800">
              {byAssignee.map((row) => (
                <li key={row.name} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-100 truncate">{row.name}</span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    {row.open} open
                    {row.overdue > 0 && (
                      <span className="text-red-600 dark:text-red-400"> · {row.overdue} overdue</span>
                    )}
                    <span className="text-slate-400"> · {row.done} done</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
          <div className="px-4 py-3 border-b border-stone-200/80 dark:border-slate-800 flex items-center gap-2">
            <Flag className="h-3.5 w-3.5 text-[#C59436]" />
            <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">Milestones</h4>
          </div>
          {milestones.length === 0 ? (
            <p className="p-4 text-xs text-slate-400">No milestones marked on this project.</p>
          ) : (
            <ul className="divide-y divide-stone-100 dark:divide-slate-800">
              {milestones.map((m) => (
                <li key={m.id} className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800 dark:text-slate-100 truncate">{m.title}</p>
                    <p className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {m.dueDate ? formatShortDate(m.dueDate) : 'No due date'}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 shrink-0',
                      m.status === 'done'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : m.isBlocked
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-500',
                    )}
                  >
                    {m.status === 'done' ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : m.isBlocked ? (
                      <OctagonAlert className="h-3.5 w-3.5" />
                    ) : null}
                    {STATUS_LABEL[m.status]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function Kpi({
  label,
  value,
  danger,
  warn,
}: {
  label: string;
  value: string | number;
  danger?: boolean;
  warn?: boolean;
}) {
  return (
    <div className="rounded-xl border border-stone-200/80 dark:border-slate-800 bg-stone-50/50 dark:bg-slate-900/40 px-3 py-2.5">
      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p
        className={cn(
          'mt-0.5 font-mono text-xl font-semibold tabular-nums',
          danger
            ? 'text-red-600 dark:text-red-400'
            : warn
              ? 'text-amber-700 dark:text-amber-400'
              : 'text-slate-900 dark:text-slate-100',
        )}
      >
        {value}
      </p>
    </div>
  );
}
