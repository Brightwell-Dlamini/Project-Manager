import React from 'react';
import {
  Sparkles,
} from 'lucide-react';
import type {
  AITaskBreakdown,
  Profile,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '../../types/domain';
import { Button, Input, Select, Textarea } from '../ui/Primitives';
import { SafeMarkdown } from './taskDetailHelpers';

export function TaskDetailPrimary({
  title,
  setTitle,
  handleSaveTitle,
  breakdown,
  setBreakdown,
  applyingBreakdown,
  handleApplyBreakdown,
  task,
  patchTask,
  tagsInput,
  setTagsInput,
  handleSaveTags,
  description,
  setDescription,
  editingDescription,
  setEditingDescription,
  handleSaveDescription,
  team,
  siblingTasks = [],
}: {
  title: string;
  setTitle: (v: string) => void;
  handleSaveTitle: () => void;
  breakdown: AITaskBreakdown | null;
  setBreakdown: (v: AITaskBreakdown | null) => void;
  applyingBreakdown: boolean;
  handleApplyBreakdown: (mode: 'all' | 'description' | 'subtasks') => void;
  task: TaskItem;
  patchTask: (patch: Record<string, unknown>) => Promise<void>;
  tagsInput: string;
  setTagsInput: (v: string) => void;
  handleSaveTags: () => void;
  description: string;
  setDescription: (v: string) => void;
  editingDescription: boolean;
  setEditingDescription: (v: boolean) => void;
  handleSaveDescription: () => void;
  team: Profile[];
  /** Other tasks in the same project — used for blocked-by picker */
  siblingTasks?: TaskItem[];
}) {
  const clientVisible = task.clientVisible !== false;
  const blockerOptions = siblingTasks.filter((t) => t.id !== task.id);

  return (
    <>
      {/* Title */}
      <div>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={handleSaveTitle}
          className="w-full font-display text-xl font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-0 focus:outline-none focus:ring-2 focus:ring-[#C59436] rounded px-1 -mx-1"
        />
      </div>

      {/* AI Breakdown Preview Panel */}
      {breakdown && (
        <div className="rounded-xl border border-[#C59436]/45 bg-[#FFFDF8] dark:bg-[#16181E] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#B88424] dark:text-[#E0B153]" />
              <span className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                Suggested Scope & Subtasks
              </span>
            </div>
            <button
              type="button"
              onClick={() => setBreakdown(null)}
              className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              Dismiss
            </button>
          </div>

          {breakdown.priorityAdvice && (
            <p className="text-xs text-[#9E721F] dark:text-[#E0B153]">{breakdown.priorityAdvice}</p>
          )}

          <div className="rounded-lg border border-stone-200/80 dark:border-slate-800 bg-white dark:bg-[#11161F] p-3 text-xs text-slate-700 dark:text-slate-300">
            <SafeMarkdown text={breakdown.improvedDescription} />
          </div>

          {breakdown.subtasks.length > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Proposed Subtasks ({breakdown.subtasks.length})
              </p>
              <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                {breakdown.subtasks.map((s, idx) => (
                  <li key={idx} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#C59436]" />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <Button size="sm" variant="secondary" disabled={applyingBreakdown} onClick={() => void handleApplyBreakdown('description')}>
              Apply Description Only
            </Button>
            <Button size="sm" variant="secondary" disabled={applyingBreakdown} onClick={() => void handleApplyBreakdown('subtasks')}>
              Add Subtasks Only
            </Button>
            <Button size="sm" variant="accent" disabled={applyingBreakdown} onClick={() => void handleApplyBreakdown('all')}>
              {applyingBreakdown ? 'Applying...' : 'Apply All'}
            </Button>
          </div>
        </div>
      )}

      {/* Metadata Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-5 border-b border-stone-200/80 dark:border-slate-800">
        <div>
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">Status</label>
          <Select value={task.status} onChange={(e) => patchTask({ status: e.target.value as TaskStatus })} className="py-1.5 text-xs">
            <option value="backlog">Backlog</option>
            <option value="todo">To Do</option>
            <option value="in_progress">In Progress</option>
            <option value="review">Review</option>
            <option value="done">Done</option>
          </Select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">Priority</label>
          <Select value={task.priority} onChange={(e) => patchTask({ priority: e.target.value as TaskPriority })} className="py-1.5 text-xs">
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </Select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">Assignee</label>
          <Select
            value={task.assigneeId ? String(task.assigneeId) : ''}
            onChange={(e) => patchTask({ assigneeId: e.target.value ? Number(e.target.value) : null })}
            className="py-1.5 text-xs"
          >
            <option value="">Unassigned</option>
            {team.filter((m) => m.isActive).map((m) => (
              <option key={m.id} value={m.id}>{m.fullName || m.email}</option>
            ))}
          </Select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">Due date</label>
          <Input
            type="date"
            value={task.dueDate ? task.dueDate.slice(0, 10) : ''}
            onChange={(e) => patchTask({ dueDate: e.target.value || null })}
            className="py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Schedule + blockers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-5 border-b border-stone-200/80 dark:border-slate-800">
        <div>
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Start date
          </label>
          <Input
            type="date"
            value={task.startDate ? task.startDate.slice(0, 10) : ''}
            onChange={(e) => patchTask({ startDate: e.target.value || null })}
            className="py-1.5 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Blocked by
          </label>
          <Select
            value={task.blockedByTaskId ? String(task.blockedByTaskId) : ''}
            onChange={(e) => {
              const id = e.target.value ? Number(e.target.value) : null;
              void patchTask({ blockedByTaskId: id, isBlocked: id != null });
            }}
            className="py-1.5 text-xs"
          >
            <option value="">None</option>
            {blockerOptions.map((t) => (
              <option key={t.id} value={t.id}>
                #{t.id} {t.title.slice(0, 48)}{t.title.length > 48 ? '…' : ''} ({t.status})
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="pb-5 border-b border-stone-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
        <div>
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Marked blocked
          </label>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Shows a blocked badge on the board. Auto-on when a blocker task is linked.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={task.isBlocked}
          onClick={() => void patchTask({ isBlocked: !task.isBlocked })}
          className={
            (task.isBlocked ? 'bg-amber-600' : 'bg-stone-300 dark:bg-slate-600') +
            ' relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors'
          }
        >
          <span
            className={
              (task.isBlocked ? 'translate-x-5' : 'translate-x-1') +
              ' pointer-events-none inline-block h-4 w-4 mt-1 rounded-full bg-white shadow transition'
            }
          />
        </button>
      </div>

      {/* Tags */}
      <div className="pb-5 border-b border-stone-200/80 dark:border-slate-800">
        <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">Tags</label>
        <Input
          value={tagsInput}
          onChange={(e) => setTagsInput(e.target.value)}
          onBlur={handleSaveTags}
          placeholder="tag1, tag2"
          className="text-xs"
        />
      </div>

      {/* Client visibility */}
      <div className="pb-5 border-b border-stone-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
        <div>
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Visible to client
          </label>
          <p className="text-[11px] text-slate-400 mt-0.5">
            When off, this task stays internal and is hidden from the client portal.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={clientVisible}
          onClick={() => void patchTask({ clientVisible: !clientVisible })}
          className={
            (clientVisible ? 'bg-[#245C45]' : 'bg-stone-300 dark:bg-slate-600') +
            ' relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors'
          }
        >
          <span
            className={
              (clientVisible ? 'translate-x-5' : 'translate-x-1') +
              ' pointer-events-none inline-block h-4 w-4 mt-1 rounded-full bg-white shadow transition'
            }
          />
        </button>
      </div>

      {/* Description */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Description</label>
          {!editingDescription && (
            <button type="button" onClick={() => setEditingDescription(true)} className="text-[11px] text-[#9E721F] dark:text-[#E0B153] cursor-pointer">
              Edit
            </button>
          )}
        </div>
        {editingDescription ? (
          <div className="space-y-2">
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={6} className="text-xs" />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => { setEditingDescription(false); setDescription(task.description ?? ''); }}>Cancel</Button>
              <Button size="sm" variant="accent" onClick={() => void handleSaveDescription()}>Save</Button>
            </div>
          </div>
        ) : (
          <div
            onClick={() => setEditingDescription(true)}
            className="rounded-lg border border-stone-200/80 dark:border-slate-800 bg-stone-50/50 dark:bg-slate-900/40 p-3 text-xs text-slate-700 dark:text-slate-300 min-h-[72px] cursor-text"
          >
            {task.description ? (
              <SafeMarkdown text={task.description} />
            ) : (
              <span className="text-slate-400 dark:text-slate-500">
                Add acceptance criteria or technical notes (or use Smart Breakdown)...
              </span>
            )}
          </div>
        )}
      </div>
    </>
  );
}
