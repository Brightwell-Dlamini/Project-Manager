import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock3,
  Flag,
  Megaphone,
  Milestone,
  ShieldAlert,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { cn, formatShortDate } from '../../lib/utils';
import type {
  Profile,
  Project,
  ProjectRisk,
  ProjectUpdate,
  TaskItem,
  TaskStatus,
} from '../../types/domain';
import { Button } from '../ui/Primitives';
import { PipelineDistributionBar } from '../ui/DataViz';
import { ProjectCommercialStrip } from './ProjectCommercialStrip';

const STATUS_LABEL: Record<TaskStatus, string> = {
  backlog: 'Backlog',
  todo: 'To do',
  in_progress: 'In progress',
  review: 'Review',
  done: 'Done',
};

export function ProjectCommandCenter({
  project,
  tasks,
  team,
  onSelectTask,
  onOpenDelivery,
  onOpenBoard,
}: {
  project: Project;
  tasks: TaskItem[];
  team: Profile[];
  onSelectTask: (taskId: number) => void;
  onOpenDelivery: () => void;
  onOpenBoard: () => void;
}) {
  const [updates, setUpdates] = useState<ProjectUpdate[]>([]);
  const [risks, setRisks] = useState<ProjectRisk[]>([]);
  const [loadingExtras, setLoadingExtras] = useState(true);

  const loadExtras = useCallback(async () => {
    setLoadingExtras(true);
    try {
      const [u, r] = await Promise.all([
        apiFetch<{ updates: ProjectUpdate[] }>(`/api/projects/${project.id}/updates`),
        apiFetch<{ risks: ProjectRisk[] }>(`/api/projects/${project.id}/risks`),
      ]);
      setUpdates(u.updates ?? []);
      setRisks(r.risks ?? []);
    } catch {
      setUpdates([]);
      setRisks([]);
    } finally {
      setLoadingExtras(false);
    }
  }, [project.id]);

  useEffect(() => {
    void loadExtras();
  }, [loadExtras]);

  const today = new Date().toISOString().slice(0, 10);
  const inSeven = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

  const attention = useMemo(() => {
    const open = tasks.filter((t) => t.status !== 'done');
    const overdue = open.filter((t) => t.dueDate && t.dueDate < today);
    const blocked = open.filter((t) => t.isBlocked);
    const dueSoon = open.filter(
      (t) => t.dueDate && t.dueDate >= today && t.dueDate <= inSeven && !t.isBlocked,
    );
    const milestones = open.filter((t) => t.isMilestone);
    return { overdue, blocked, dueSoon, milestones };
  }, [tasks, today, inSeven]);

  const pipeline = useMemo(() => {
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

  const done = pipeline.done;
  const total = tasks.length;
  const pct = total ? Math.round((done / total) * 100) : 0;

  const openRisks = risks.filter((r) => r.status !== 'closed');
  const criticalRisks = openRisks.filter((r) => r.severity === 'critical' || r.severity === 'high');
  const recentUpdates = [...updates]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 4);

  const nameFor = (id: number | null) => {
    if (!id) return 'Unassigned';
    const p = team.find((m) => m.id === id);
    return p?.fullName || p?.email || `User #${id}`;
  };

  const AttentionList = ({
    title,
    icon,
    items,
    empty,
    tone,
  }: {
    title: string;
    icon: ReactNode;
    items: TaskItem[];
    empty: string;
    tone: string;
  }) => (
    <div className="rounded-xl border border-stone-200/80 dark:border-slate-800 overflow-hidden">
      <div className={cn('px-3 py-2 flex items-center gap-2 text-xs font-semibold', tone)}>
        {icon}
        {title}
        <span className="ml-auto tabular-nums font-mono">{items.length}</span>
      </div>
      <ul className="divide-y divide-stone-100 dark:divide-slate-800/80 max-h-44 overflow-y-auto">
        {items.length === 0 ? (
          <li className="px-3 py-3 text-xs text-slate-400">{empty}</li>
        ) : (
          items.slice(0, 6).map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => onSelectTask(t.id)}
                className="w-full text-left px-3 py-2 hover:bg-stone-50 dark:hover:bg-slate-800/50 cursor-pointer"
              >
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                  {t.title}
                </div>
                <div className="text-[11px] text-slate-500 flex flex-wrap gap-2 mt-0.5">
                  <span>{STATUS_LABEL[t.status]}</span>
                  {t.dueDate && <span>Due {formatShortDate(t.dueDate)}</span>}
                  <span>{nameFor(t.assigneeId)}</span>
                </div>
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] p-3">
          <p className="text-[10px] uppercase tracking-wide text-slate-400">Complete</p>
          <p className="text-2xl font-semibold tabular-nums mt-1">{pct}%</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {done}/{total} tasks
          </p>
        </div>
        <div className="rounded-xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] p-3">
          <p className="text-[10px] uppercase tracking-wide text-slate-400">Needs attention</p>
          <p className="text-2xl font-semibold tabular-nums mt-1 text-amber-700 dark:text-amber-400">
            {attention.overdue.length + attention.blocked.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {attention.overdue.length} overdue · {attention.blocked.length} blocked
          </p>
        </div>
        <div className="rounded-xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] p-3">
          <p className="text-[10px] uppercase tracking-wide text-slate-400">Open risks</p>
          <p className="text-2xl font-semibold tabular-nums mt-1">
            {openRisks.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {criticalRisks.length} high/critical
          </p>
        </div>
        <div className="rounded-xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] p-3">
          <p className="text-[10px] uppercase tracking-wide text-slate-400">Client</p>
          <p className="text-sm font-semibold mt-1 truncate">
            {project.primaryClient?.company || project.primaryClient?.name || 'Internal'}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {project.primaryClientId ? 'Portal via org link' : 'No client linked'}
          </p>
        </div>
      </section>

      <div className="rounded-xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Pipeline</h3>
          <Button type="button" size="sm" variant="secondary" onClick={onOpenBoard}>
            Open board
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
        <PipelineDistributionBar counts={pipeline} />
      </div>

      <ProjectCommercialStrip projectId={project.id} />

      <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <AttentionList
          title="Overdue"
          icon={<Clock3 className="h-3.5 w-3.5" />}
          items={attention.overdue}
          empty="Nothing overdue"
          tone="bg-red-50 text-red-800 dark:bg-red-950/30 dark:text-red-300"
        />
        <AttentionList
          title="Blocked"
          icon={<ShieldAlert className="h-3.5 w-3.5" />}
          items={attention.blocked}
          empty="No blocked work"
          tone="bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-300"
        />
        <AttentionList
          title="Due in 7 days"
          icon={<Flag className="h-3.5 w-3.5" />}
          items={attention.dueSoon}
          empty="Nothing due this week"
          tone="bg-sky-50 text-sky-900 dark:bg-sky-950/30 dark:text-sky-300"
        />
        <AttentionList
          title="Open milestones"
          icon={<Milestone className="h-3.5 w-3.5" />}
          items={attention.milestones}
          empty="No open milestones"
          tone="bg-violet-50 text-violet-900 dark:bg-violet-950/30 dark:text-violet-300"
        />
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="rounded-xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
          <div className="px-3 py-2 flex items-center gap-2 border-b border-stone-200/80 dark:border-slate-800">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Open risks
            </h3>
            <button
              type="button"
              onClick={onOpenDelivery}
              className="ml-auto text-[11px] font-medium text-[#9E721F] hover:underline cursor-pointer"
            >
              Manage
            </button>
          </div>
          {loadingExtras ? (
            <p className="px-3 py-4 text-xs text-slate-400">Loading…</p>
          ) : openRisks.length === 0 ? (
            <p className="px-3 py-4 text-xs text-slate-400 flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> No open risks
            </p>
          ) : (
            <ul className="divide-y divide-stone-100 dark:divide-slate-800/80 max-h-48 overflow-y-auto">
              {openRisks.slice(0, 5).map((r) => (
                <li key={r.id} className="px-3 py-2.5">
                  <div className="text-sm font-medium truncate">{r.title}</div>
                  <div className="text-[11px] text-slate-500 capitalize mt-0.5">
                    {r.severity} · {r.status}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
          <div className="px-3 py-2 flex items-center gap-2 border-b border-stone-200/80 dark:border-slate-800">
            <Megaphone className="h-3.5 w-3.5 text-[#9E721F]" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Latest updates
            </h3>
            <button
              type="button"
              onClick={onOpenDelivery}
              className="ml-auto text-[11px] font-medium text-[#9E721F] hover:underline cursor-pointer"
            >
              Delivery
            </button>
          </div>
          {loadingExtras ? (
            <p className="px-3 py-4 text-xs text-slate-400">Loading…</p>
          ) : recentUpdates.length === 0 ? (
            <p className="px-3 py-4 text-xs text-slate-400">No updates yet. Publish from Delivery.</p>
          ) : (
            <ul className="divide-y divide-stone-100 dark:divide-slate-800/80 max-h-48 overflow-y-auto">
              {recentUpdates.map((u) => (
                <li key={u.id} className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium truncate flex-1">{u.title}</span>
                    {u.isPublished ? (
                      <span className="text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">
                        Live
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold uppercase text-slate-400">Draft</span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {formatShortDate(u.createdAt)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
        <div className="px-3 py-2 border-b border-stone-200/80 dark:border-slate-800 flex items-center gap-2">
          <Circle className="h-3.5 w-3.5 text-sky-600" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            In progress & review
          </h3>
        </div>
        <ul className="divide-y divide-stone-100 dark:divide-slate-800/80">
          {tasks.filter((t) => t.status === 'in_progress' || t.status === 'review').length === 0 ? (
            <li className="px-3 py-4 text-xs text-slate-400">Nothing actively moving — check the board.</li>
          ) : (
            tasks
              .filter((t) => t.status === 'in_progress' || t.status === 'review')
              .slice(0, 8)
              .map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => onSelectTask(t.id)}
                    className="w-full text-left px-3 py-2.5 hover:bg-stone-50 dark:hover:bg-slate-800/50 cursor-pointer flex items-center gap-3"
                  >
                    <span className="text-sm font-medium truncate flex-1">{t.title}</span>
                    <span className="text-[11px] text-slate-500 shrink-0">{STATUS_LABEL[t.status]}</span>
                    <span className="text-[11px] text-slate-400 shrink-0 hidden sm:inline">
                      {nameFor(t.assigneeId)}
                    </span>
                  </button>
                </li>
              ))
          )}
        </ul>
      </section>
    </div>
  );
}
