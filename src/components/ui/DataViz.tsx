import { motion } from 'motion/react';
import { cn } from '../../lib/utils';
import type { TaskPriority, TaskStatus } from '../../types/domain';

export function CompletionRing({
  percentage,
  size = 64,
  strokeWidth = 6,
  label,
  className,
}: {
  percentage: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className={cn('relative inline-flex items-center justify-center shrink-0', className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-stone-200/80 dark:text-slate-800"
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#C59436"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums leading-none">
          {clamped}%
        </span>
        {label && (
          <span className="mt-0.5 text-[9px] text-slate-400 uppercase tracking-wider leading-none">
            {label}
          </span>
        )}
      </div>
    </div>
  );
}

const PIPELINE_SEGMENTS: Array<{
  key: TaskStatus;
  label: string;
  barClass: string;
  dotClass: string;
}> = [
  { key: 'backlog', label: 'Backlog', barClass: 'bg-stone-300 dark:bg-slate-700', dotClass: 'bg-stone-400 dark:bg-slate-600' },
  { key: 'todo', label: 'To Do', barClass: 'bg-slate-500 dark:bg-slate-500', dotClass: 'bg-slate-500' },
  { key: 'in_progress', label: 'In Progress', barClass: 'bg-blue-600 dark:bg-blue-500', dotClass: 'bg-blue-600 dark:bg-blue-500' },
  { key: 'review', label: 'Review', barClass: 'bg-[#C59436]', dotClass: 'bg-[#C59436]' },
  { key: 'done', label: 'Done', barClass: 'bg-emerald-600 dark:bg-emerald-500', dotClass: 'bg-emerald-600 dark:bg-emerald-500' },
];

export function PipelineDistributionBar({
  counts,
  compact = false,
}: {
  counts: Record<TaskStatus, number>;
  compact?: boolean;
}) {
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);

  return (
    <div className="space-y-2.5">
      <div className="h-2 w-full rounded-full bg-stone-100 dark:bg-slate-800/80 overflow-hidden flex gap-px">
        {total === 0 ? (
          <div className="h-full w-full bg-stone-200/70 dark:bg-slate-800" />
        ) : (
          PIPELINE_SEGMENTS.map((seg) => {
            const count = counts[seg.key] ?? 0;
            if (count <= 0) return null;
            const pct = (count / total) * 100;
            return (
              <div
                key={seg.key}
                title={`${seg.label}: ${count}`}
                className={cn('h-full transition-all duration-300', seg.barClass)}
                style={{ width: `${pct}%` }}
              />
            );
          })
        )}
      </div>

      <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-1.5', compact ? 'text-[11px]' : 'text-xs')}>
        {PIPELINE_SEGMENTS.map((seg) => {
          const count = counts[seg.key] ?? 0;
          return (
            <div key={seg.key} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
              <span className={cn('h-2 w-2 rounded-full shrink-0', seg.dotClass)} />
              <span>{seg.label}</span>
              <span className="font-mono text-slate-900 dark:text-slate-200 font-medium tabular-nums">
                {count}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PrioritySignal({ priority }: { priority: TaskPriority }) {
  const level = priority === 'urgent' ? 4 : priority === 'high' ? 3 : priority === 'medium' ? 2 : 1;
  const activeColor =
    priority === 'urgent'
      ? 'bg-red-600 dark:bg-red-400'
      : priority === 'high'
        ? 'bg-[#C59436]'
        : priority === 'medium'
          ? 'bg-blue-600 dark:bg-blue-400'
          : 'bg-slate-400 dark:bg-slate-500';

  return (
    <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
      {[1, 2, 3, 4].map((bar) => (
        <span
          key={bar}
          className={cn(
            'w-[2.5px] rounded-[1px]',
            bar === 1 && 'h-[4px]',
            bar === 2 && 'h-[6.5px]',
            bar === 3 && 'h-[9px]',
            bar === 4 && 'h-[11.5px]',
            bar <= level ? activeColor : 'bg-stone-200 dark:bg-slate-700',
          )}
        />
      ))}
    </span>
  );
}
