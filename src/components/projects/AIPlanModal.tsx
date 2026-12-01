import { useState } from 'react';
import { Check, Flag, Loader2, Sparkles } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { PRIORITY_META, cn } from '../../lib/utils';
import type { AIPlannedTask, AIProjectPlan, Project, TaskItem } from '../../types/domain';
import { Button, Modal, Textarea } from '../ui/Primitives';
import { PrioritySignal } from '../ui/DataViz';

function offsetDaysToIso(days: number): string {
  const safeDays = Math.max(1, Math.min(90, Math.round(days || 7)));
  const d = new Date(Date.now() + safeDays * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function AIPlanModal({
  open,
  onClose,
  project,
  onTasksCommitted,
}: {
  open: boolean;
  onClose: () => void;
  project: Project;
  onTasksCommitted: (created: TaskItem[]) => void;
}) {
  const [goal, setGoal] = useState('');
  const [generating, setGenerating] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<AIProjectPlan | null>(null);
  const [selectedIndexes, setSelectedIndexes] = useState<number[]>([]);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const res = await apiFetch<{ plan: AIProjectPlan }>(`/api/projects/${project.id}/ai-plan`, {
        method: 'POST',
        body: JSON.stringify({ goal: goal.trim() || undefined }),
      });
      setPlan(res.plan);
      setSelectedIndexes(res.plan.suggestedTasks.map((_, i) => i));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate plan');
    } finally {
      setGenerating(false);
    }
  };

  const toggleIndex = (idx: number) => {
    setSelectedIndexes((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx],
    );
  };

  const handleCommit = async () => {
    if (!plan || selectedIndexes.length === 0) return;
    setCommitting(true);
    setError(null);
    try {
      const chosen: AIPlannedTask[] = selectedIndexes
        .map((i) => plan.suggestedTasks[i])
        .filter(Boolean);

      const res = await apiFetch<{ tasks: TaskItem[] }>(
        `/api/projects/${project.id}/ai-plan/commit`,
        {
          method: 'POST',
          body: JSON.stringify({
            tasks: chosen.map((t) => ({
              title: t.title,
              description: t.description,
              priority: t.priority,
              status: t.status,
              dueDate: offsetDaysToIso(t.dueOffsetDays),
              tags: t.tags.slice(0, 5),
              isMilestone: t.isMilestone,
              subtasks: t.subtasks.slice(0, 6),
            })),
          }),
        },
      );

      onTasksCommitted(res.tasks);
      setPlan(null);
      setGoal('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add selected tasks');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Smart Project Planner"
      description={`Draft structured deliverables, milestones, and subtasks for ${project.title}.`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Focus or Sprint Objective (optional)
          </label>
          <Textarea
            rows={2}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="e.g. Prepare Q2 launch deliverables, QA sign-off, and client handoff..."
          />
          <div className="flex justify-end">
            <Button
              type="button"
              variant="accent"
              size="sm"
              disabled={generating || committing}
              onClick={handleGenerate}
            >
              {generating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Drafting Plan...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  {plan ? 'Regenerate Plan' : 'Generate Task Plan'}
                </>
              )}
            </Button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {plan && (
          <div className="space-y-3 pt-2 border-t border-stone-200/80 dark:border-slate-800">
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {plan.rationale}
            </p>

            <div className="space-y-2.5 max-h-[45vh] overflow-y-auto pr-1">
              {plan.suggestedTasks.map((task, idx) => {
                const selected = selectedIndexes.includes(idx);
                const priority = PRIORITY_META[task.priority];
                return (
                  <button
                    key={`${task.title}-${idx}`}
                    type="button"
                    onClick={() => toggleIndex(idx)}
                    className={cn(
                      'w-full text-left rounded-xl border p-3.5 transition-all cursor-pointer',
                      selected
                        ? 'border-[#C59436] bg-[#C59436]/[0.05] dark:bg-[#C59436]/10'
                        : 'border-stone-200/90 dark:border-slate-800 opacity-65 hover:opacity-100',
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className={cn(
                            'mt-0.5 h-4 w-4 rounded flex items-center justify-center border shrink-0',
                            selected
                              ? 'bg-[#C59436] border-[#C59436] text-white'
                              : 'border-stone-300 dark:border-slate-700',
                          )}
                        >
                          {selected && <Check className="h-3 w-3" />}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {task.title}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="inline-flex items-center gap-1">
                              <PrioritySignal priority={task.priority} />
                              <span className={priority.textClass}>{priority.label}</span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              Due {offsetDaysToIso(task.dueOffsetDays)}
                            </span>
                            {task.isMilestone && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 text-[#9E721F] dark:text-[#E0B153] font-medium">
                                  <Flag className="h-3 w-3" />
                                  Milestone
                                </span>
                              </>
                            )}
                            {task.subtasks.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{task.subtasks.length} subtasks</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3 pt-2">
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {selectedIndexes.length} of {plan.suggestedTasks.length} selected
              </span>
              <div className="flex items-center gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={committing || selectedIndexes.length === 0}
                  onClick={handleCommit}
                >
                  {committing ? 'Adding Tasks...' : `Add ${selectedIndexes.length} Tasks to Board`}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
