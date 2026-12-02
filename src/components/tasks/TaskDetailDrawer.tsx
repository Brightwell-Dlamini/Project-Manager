import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckSquare,
  Download,
  Flag,
  History,
  Loader2,
  MessageSquare,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiDownload, apiFetch } from '../../lib/api';
import { formatDateTime, formatFileSize, cn } from '../../lib/utils';
import type {
  AITaskBreakdown,
  ActivityLog,
  Profile,
  Subtask,
  TaskAttachment,
  TaskComment,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '../../types/domain';
import { Avatar, Button, Input, Select, Textarea } from '../ui/Primitives';

interface TaskBundle {
  task: TaskItem;
  subtasks: Subtask[];
  comments: TaskComment[];
  attachments: TaskAttachment[];
  activity: ActivityLog[];
}

export function TaskDetailDrawer({
  taskId,
  currentUser,
  team,
  onClose,
  onTaskUpdated,
  onTaskDeleted,
  realtimeTick,
}: {
  taskId: number | null;
  currentUser: Profile;
  team: Profile[];
  onClose: () => void;
  onTaskUpdated: (task: TaskItem) => void;
  onTaskDeleted: (taskId: number) => void;
  realtimeTick: number;
}) {
  const [bundle, setBundle] = useState<TaskBundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Editable task fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [editingDescription, setEditingDescription] = useState(false);
  const [tagsInput, setTagsInput] = useState('');

  // Smart AI Breakdown
  const [breakdown, setBreakdown] = useState<AITaskBreakdown | null>(null);
  const [breakingDown, setBreakingDown] = useState(false);
  const [applyingBreakdown, setApplyingBreakdown] = useState(false);

  // Subtasks
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');

  // Comments + @mentions
  const [commentBody, setCommentBody] = useState('');
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionedIds, setMentionedIds] = useState<number[]>([]);
  const [postingComment, setPostingComment] = useState(false);

  // Upload
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const loadTaskBundle = useCallback(async (id: number) => {
    try {
      setError(null);
      const data = await apiFetch<TaskBundle>(`/api/tasks/${id}`);
      setBundle(data);
      setTitle(data.task.title);
      setDescription(data.task.description ?? '');
      setTagsInput(data.task.tags.join(', '));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load task');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!taskId) {
      setBundle(null);
      setBreakdown(null);
      return;
    }
    setLoading(true);
    setEditingDescription(false);
    setBreakdown(null);
    void loadTaskBundle(taskId);
  }, [taskId, loadTaskBundle]);

  useEffect(() => {
    if (!taskId || realtimeTick === 0) return;
    void loadTaskBundle(taskId);
  }, [taskId, realtimeTick, loadTaskBundle]);

  useEffect(() => {
    if (!taskId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [taskId, onClose]);

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return team
      .filter((m) => m.isActive)
      .filter(
        (m) =>
          m.fullName.toLowerCase().includes(q) || m.email.toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [mentionQuery, team]);

  if (!taskId) return null;

  const patchTask = async (patch: Record<string, unknown>) => {
    if (!bundle) return;
    try {
      setError(null);
      const res = await apiFetch<{ task: TaskItem }>(`/api/tasks/${bundle.task.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setBundle((prev) => (prev ? { ...prev, task: res.task } : prev));
      onTaskUpdated(res.task);
      await loadTaskBundle(bundle.task.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update task');
    }
  };

  const handleSmartBreakdown = async () => {
    if (!bundle) return;
    setBreakingDown(true);
    setError(null);
    try {
      const res = await apiFetch<{ breakdown: AITaskBreakdown }>(
        `/api/tasks/${bundle.task.id}/ai-breakdown`,
        { method: 'POST' },
      );
      setBreakdown(res.breakdown);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate task breakdown');
    } finally {
      setBreakingDown(false);
    }
  };

  const handleApplyBreakdown = async (mode: 'all' | 'description' | 'subtasks') => {
    if (!bundle || !breakdown) return;
    setApplyingBreakdown(true);
    setError(null);
    try {
      if (mode === 'all' || mode === 'description') {
        await patchTask({ description: breakdown.improvedDescription });
        setDescription(breakdown.improvedDescription);
      }
      if (mode === 'all' || mode === 'subtasks') {
        for (const subTitle of breakdown.subtasks) {
          if (!subTitle.trim()) continue;
          const res = await apiFetch<{ subtasks: Subtask[] }>(
            `/api/tasks/${bundle.task.id}/subtasks`,
            {
              method: 'POST',
              body: JSON.stringify({ title: subTitle.trim() }),
            },
          );
          setBundle((prev) => (prev ? { ...prev, subtasks: res.subtasks } : prev));
        }
      }
      await loadTaskBundle(bundle.task.id);
      setBreakdown(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply breakdown');
    } finally {
      setApplyingBreakdown(false);
    }
  };

  const handleSaveDescription = async () => {
    setEditingDescription(false);
    if (!bundle || description === (bundle.task.description ?? '')) return;
    await patchTask({ description: description || null });
  };

  const handleSaveTitle = async () => {
    if (!bundle || !title.trim() || title.trim() === bundle.task.title) return;
    await patchTask({ title: title.trim() });
  };

  const handleSaveTags = async () => {
    if (!bundle) return;
    const nextTags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12);
    await patchTask({ tags: nextTags });
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle || !newSubtaskTitle.trim()) return;
    try {
      const res = await apiFetch<{ subtasks: Subtask[] }>(
        `/api/tasks/${bundle.task.id}/subtasks`,
        {
          method: 'POST',
          body: JSON.stringify({ title: newSubtaskTitle.trim() }),
        },
      );
      setNewSubtaskTitle('');
      setBundle((prev) => (prev ? { ...prev, subtasks: res.subtasks } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add subtask');
    }
  };

  const handleToggleSubtask = async (sub: Subtask) => {
    if (!bundle) return;
    try {
      const res = await apiFetch<{ subtasks: Subtask[] }>(`/api/subtasks/${sub.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isCompleted: !sub.isCompleted }),
      });
      setBundle((prev) => (prev ? { ...prev, subtasks: res.subtasks } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update subtask');
    }
  };

  const handleDeleteSubtask = async (subId: number) => {
    if (!bundle) return;
    try {
      const res = await apiFetch<{ subtasks: Subtask[] }>(`/api/subtasks/${subId}`, {
        method: 'DELETE',
      });
      setBundle((prev) => (prev ? { ...prev, subtasks: res.subtasks } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete subtask');
    }
  };

  const handleCommentChange = (val: string) => {
    setCommentBody(val);
    const match = val.match(/(?:^|\s)@([^\s@]*)$/);
    if (match) {
      setMentionQuery(match[1]);
    } else {
      setMentionQuery(null);
    }
  };

  const insertMention = (member: Profile) => {
    const label = member.fullName || member.email.split('@')[0];
    const replaced = commentBody.replace(/@([^\s@]*)$/, `@${label} `);
    setCommentBody(replaced);
    setMentionQuery(null);
    setMentionedIds((prev) => (prev.includes(member.id) ? prev : [...prev, member.id]));
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle || !commentBody.trim()) return;
    setPostingComment(true);
    try {
      const res = await apiFetch<{ comment: TaskComment }>(
        `/api/tasks/${bundle.task.id}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({
            body: commentBody.trim(),
            mentionedUserIds: mentionedIds,
          }),
        },
      );
      setCommentBody('');
      setMentionedIds([]);
      setMentionQuery(null);
      setBundle((prev) =>
        prev ? { ...prev, comments: [...prev.comments, res.comment] } : prev,
      );
      await loadTaskBundle(bundle.task.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post comment');
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    if (!bundle) return;
    try {
      await apiFetch(`/api/comments/${commentId}`, { method: 'DELETE' });
      setBundle((prev) =>
        prev
          ? { ...prev, comments: prev.comments.filter((c) => c.id !== commentId) }
          : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete comment');
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !bundle) return;
    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiFetch<{ attachment: TaskAttachment }>(
        `/api/tasks/${bundle.task.id}/attachments`,
        {
          method: 'POST',
          body: formData,
        },
      );
      setBundle((prev) =>
        prev ? { ...prev, attachments: [res.attachment, ...prev.attachments] } : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload file');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteAttachment = async (attachmentId: number) => {
    if (!bundle) return;
    try {
      await apiFetch(`/api/attachments/${attachmentId}`, { method: 'DELETE' });
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              attachments: prev.attachments.filter((a) => a.id !== attachmentId),
            }
          : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete attachment');
    }
  };

  const handleDeleteTask = async () => {
    if (!bundle) return;
    try {
      await apiFetch(`/api/tasks/${bundle.task.id}`, { method: 'DELETE' });
      onTaskDeleted(bundle.task.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete task');
    }
  };

  const task = bundle?.task;
  const canDeleteTask =
    task &&
    (currentUser.role === 'admin' ||
      currentUser.role === 'manager' ||
      task.reporterId === currentUser.id);

  const totalSubtasks = bundle?.subtasks.length ?? 0;
  const completedSubtasks = bundle?.subtasks.filter((s) => s.isCompleted).length ?? 0;
  const subtaskPct = totalSubtasks > 0 ? Math.round((completedSubtasks / totalSubtasks) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.aside
        initial={{ x: 36, opacity: 0.9 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        role="dialog"
        aria-modal="true"
        aria-label="Task Details"
        className="w-full max-w-2xl bg-white dark:bg-[#11161F] border-l border-stone-200/90 dark:border-slate-800 h-full flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b border-stone-200/80 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              #{taskId}
            </span>
            {task?.projectTitle && (
              <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {task.projectTitle}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {task && (
              <Button
                size="sm"
                variant="accent"
                disabled={breakingDown}
                onClick={handleSmartBreakdown}
              >
                {breakingDown ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Refining...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Smart Breakdown
                  </>
                )}
              </Button>
            )}
            {canDeleteTask && (
              <Button size="sm" variant="ghost" onClick={handleDeleteTask}>
                <Trash2 className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                <span className="hidden sm:inline">Delete</span>
              </Button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close task details"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          {loading || !bundle || !task ? (
            <div className="space-y-4">
              <div className="h-8 w-2/3 rounded bg-stone-100 dark:bg-slate-800 animate-pulse" />
              <div className="h-24 rounded bg-stone-100 dark:bg-slate-800 animate-pulse" />
            </div>
          ) : (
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
                    <p className="text-xs text-[#9E721F] dark:text-[#E0B153]">
                      {breakdown.priorityAdvice}
                    </p>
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
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={applyingBreakdown}
                      onClick={() => void handleApplyBreakdown('description')}
                    >
                      Apply Description Only
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={applyingBreakdown}
                      onClick={() => void handleApplyBreakdown('subtasks')}
                    >
                      Add Subtasks Only
                    </Button>
                    <Button
                      size="sm"
                      variant="accent"
                      disabled={applyingBreakdown}
                      onClick={() => void handleApplyBreakdown('all')}
                    >
                      {applyingBreakdown ? 'Applying...' : 'Apply All'}
                    </Button>
                  </div>
                </div>
              )}

              {/* Metadata Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pb-5 border-b border-stone-200/80 dark:border-slate-800">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Status
                  </label>
                  <Select
                    value={task.status}
                    onChange={(e) => patchTask({ status: e.target.value as TaskStatus })}
                    className="py-1.5 text-xs"
                  >
                    <option value="backlog">Backlog</option>
                    <option value="todo">To Do</option>
                    <option value="in_progress">In Progress</option>
                    <option value="review">Review</option>
                    <option value="done">Done</option>
                  </Select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Priority
                  </label>
                  <Select
                    value={task.priority}
                    onChange={(e) => patchTask({ priority: e.target.value as TaskPriority })}
                    className="py-1.5 text-xs"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </Select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Assignee
                  </label>
                  <Select
                    value={task.assigneeId ? String(task.assigneeId) : ''}
                    onChange={(e) =>
                      patchTask({
                        assigneeId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="py-1.5 text-xs"
                  >
                    <option value="">Unassigned</option>
                    {team
                      .filter((m) => m.isActive)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.fullName || m.email}
                        </option>
                      ))}
                  </Select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Due Date
                  </label>
                  <Input
                    type="date"
                    value={task.dueDate ?? ''}
                    onChange={(e) => patchTask({ dueDate: e.target.value || null })}
                    className="py-1.5 text-xs font-mono"
                  />
                </div>
              </div>

              {/* Tags & Milestone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Tags (comma-separated)
                  </label>
                  <Input
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    onBlur={handleSaveTags}
                    placeholder="api, security, sprint-4"
                    className="py-1.5 text-xs"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={task.isMilestone}
                    onChange={(e) => patchTask({ isMilestone: e.target.checked })}
                    className="rounded border-stone-300 text-[#C59436] focus:ring-[#C59436]"
                  />
                  <Flag className="h-3.5 w-3.5 text-[#C59436]" />
                  <span>Project Milestone</span>
                </label>
              </div>

              {/* Description */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Description
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      editingDescription
                        ? void handleSaveDescription()
                        : setEditingDescription(true)
                    }
                    className="text-xs font-medium text-[#9E721F] dark:text-[#E0B153] hover:underline cursor-pointer"
                  >
                    {editingDescription ? 'Save' : 'Edit'}
                  </button>
                </div>

                {editingDescription ? (
                  <Textarea
                    rows={5}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Write task details using plain text or basic markdown..."
                  />
                ) : (
                  <div
                    onClick={() => setEditingDescription(true)}
                    className="rounded-xl border border-stone-200/90 dark:border-slate-800 p-3.5 text-sm text-slate-700 dark:text-slate-300 min-h-[72px] cursor-text"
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

              {/* Subtasks */}
              <div className="pt-4 border-t border-stone-200/80 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <CheckSquare className="h-4 w-4 text-slate-400" />
                    <span>Subtasks</span>
                  </div>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {completedSubtasks}/{totalSubtasks}
                  </span>
                </div>

                {totalSubtasks > 0 && (
                  <div className="h-1.5 w-full rounded-full bg-stone-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[#C59436] rounded-full transition-all duration-300"
                      style={{ width: `${subtaskPct}%` }}
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  {bundle.subtasks.map((sub) => (
                    <div
                      key={sub.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-stone-50 dark:hover:bg-slate-800/50"
                    >
                      <label className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sub.isCompleted}
                          onChange={() => void handleToggleSubtask(sub)}
                          className="rounded border-stone-300 text-[#C59436] focus:ring-[#C59436]"
                        />
                        <span
                          className={cn(
                            'text-sm truncate',
                            sub.isCompleted
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-800 dark:text-slate-200',
                          )}
                        >
                          {sub.title}
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSubtask(sub.id)}
                        aria-label="Delete subtask"
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleAddSubtask} className="flex items-center gap-2">
                  <Input
                    value={newSubtaskTitle}
                    onChange={(e) => setNewSubtaskTitle(e.target.value)}
                    placeholder="Add a subtask..."
                    className="py-1.5 text-xs"
                  />
                  <Button type="submit" size="sm" variant="secondary">
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </Button>
                </form>
              </div>

              {/* Attachments */}
              <div className="pt-4 border-t border-stone-200/80 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <Paperclip className="h-4 w-4 text-slate-400" />
                    <span>Attachments</span>
                  </div>
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      onChange={handleUploadFile}
                      className="hidden"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {uploading ? 'Uploading...' : 'Attach File'}
                    </Button>
                  </div>
                </div>

                {bundle.attachments.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No files attached yet (stored in private workspace storage).
                  </p>
                ) : (
                  <div className="divide-y divide-stone-100 dark:divide-slate-800 border border-stone-200/90 dark:border-slate-800 rounded-xl">
                    {bundle.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {att.fileName}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {formatFileSize(att.fileSize)} ·{' '}
                            {att.uploader?.fullName ?? 'Teammate'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              void apiDownload(
                                `/api/attachments/${att.id}/download`,
                                att.fileName,
                              )
                            }
                            aria-label={`Download ${att.fileName}`}
                            className="p-1.5 text-slate-500 hover:text-blue-600 cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          {(currentUser.role === 'admin' ||
                            currentUser.role === 'manager' ||
                            att.uploadedById === currentUser.id) && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteAttachment(att.id)}
                              aria-label={`Delete ${att.fileName}`}
                              className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Comments Thread with @mentions */}
              <div className="pt-4 border-t border-stone-200/80 dark:border-slate-800 space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <MessageSquare className="h-4 w-4 text-slate-400" />
                  <span>Comments ({bundle.comments.length})</span>
                </div>

                <div className="space-y-3">
                  {bundle.comments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl border border-stone-200/90 dark:border-slate-800 p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Avatar
                            name={c.author?.fullName || c.author?.email || 'User'}
                            avatarUrl={c.author?.avatarUrl}
                            size="xs"
                          />
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {c.author?.fullName || c.author?.email}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {formatDateTime(c.createdAt)}
                          </span>
                        </div>
                        {(c.authorId === currentUser.id ||
                          currentUser.role === 'admin' ||
                          currentUser.role === 'manager') && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteComment(c.id)}
                            aria-label="Delete comment"
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                        <MentionHighlightedText text={c.body} />
                      </p>
                    </div>
                  ))}
                </div>

                <form onSubmit={handlePostComment} className="relative space-y-2">
                  {mentionCandidates.length > 0 && (
                    <div className="absolute bottom-full left-0 mb-1 w-64 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-lg divide-y divide-stone-100 dark:divide-slate-700 z-10">
                      {mentionCandidates.map((member) => (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => insertMention(member)}
                          className="w-full px-3 py-2 text-left text-xs flex items-center gap-2 hover:bg-stone-50 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          <Avatar
                            name={member.fullName || member.email}
                            avatarUrl={member.avatarUrl}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                              {member.fullName || member.email}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {member.department}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  <Textarea
                    rows={2}
                    value={commentBody}
                    onChange={(e) => handleCommentChange(e.target.value)}
                    placeholder="Write a comment... type @ to mention a teammate"
                  />
                  <div className="flex justify-end">
                    <Button type="submit" size="sm" disabled={postingComment || !commentBody.trim()}>
                      <Send className="h-3.5 w-3.5" />
                      {postingComment ? 'Posting...' : 'Comment'}
                    </Button>
                  </div>
                </form>
              </div>

              {/* Activity Audit Log */}
              <div className="pt-4 border-t border-stone-200/80 dark:border-slate-800 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <History className="h-4 w-4 text-slate-400" />
                  <span>Activity Audit Log</span>
                </div>

                <div className="space-y-2">
                  {bundle.activity.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-start justify-between gap-3 text-xs text-slate-600 dark:text-slate-400"
                    >
                      <div>
                        <span className="font-medium text-slate-900 dark:text-slate-200">
                          {log.actor?.fullName ?? 'System'}
                        </span>{' '}
                        <span>{formatAuditMessage(log, team)}</span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                        {formatDateTime(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </motion.aside>
    </div>
  );
}

function SafeMarkdown({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 leading-relaxed">
      {lines.map((line, idx) => {
        if (line.startsWith('### ')) {
          return (
            <h4 key={idx} className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {line.slice(4)}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={idx} className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {line.slice(3)}
            </h3>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={idx} className="flex gap-2 pl-2">
              <span aria-hidden="true">•</span>
              <span>{line.slice(2)}</span>
            </div>
          );
        }
        if (!line.trim()) {
          return <div key={idx} className="h-1.5" />;
        }
        return <p key={idx}>{line}</p>;
      })}
    </div>
  );
}

function MentionHighlightedText({ text }: { text: string }) {
  const parts = text.split(/(@[A-Za-z0-9_.-]+(?:\s[A-Za-z0-9_.-]+)?)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith('@') ? (
          <span key={i} className="font-semibold text-[#9E721F] dark:text-[#E0B153]">
            {part}
          </span>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

function formatAuditMessage(log: ActivityLog, team: Profile[]): string {
  const nameById = (id: unknown) => {
    if (typeof id !== 'number') return 'Unassigned';
    return team.find((m) => m.id === id)?.fullName ?? `User #${id}`;
  };

  if (log.action === 'task.created') return 'created this task';
  if (log.action === 'comment.added') return 'added a comment';
  if (log.action === 'attachment.added') {
    const fn = (log.changes.fileName as string | undefined) ?? 'a file';
    return `uploaded ${fn}`;
  }

  const parts: string[] = [];
  if (log.changes.status) {
    const s = log.changes.status as { from?: string; to?: string };
    parts.push(`changed status from ${s.from?.replace('_', ' ')} to ${s.to?.replace('_', ' ')}`);
  }
  if (log.changes.assigneeId) {
    const a = log.changes.assigneeId as { from?: number | null; to?: number | null };
    parts.push(`reassigned from ${nameById(a.from)} to ${nameById(a.to)}`);
  }
  if (log.changes.priority) {
    const p = log.changes.priority as { from?: string; to?: string };
    parts.push(`changed priority from ${p.from} to ${p.to}`);
  }
  if (log.changes.dueDate) {
    const d = log.changes.dueDate as { from?: string | null; to?: string | null };
    parts.push(`updated due date (${d.from ?? 'none'} -> ${d.to ?? 'none'})`);
  }
  if (log.changes.title) {
    parts.push('renamed the task');
  }
  return parts.join('; ') || 'updated task';
}
