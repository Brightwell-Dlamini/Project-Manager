import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../../lib/api';
import type {
  AITaskBreakdown,
  ActivityLog,
  Profile,
  Subtask,
  TaskAttachment,
  TaskComment,
  TaskItem,
} from '../../types/domain';
import { TaskDetailView } from './TaskDetailView';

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
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [editingDescription, setEditingDescription] = useState(false);
  const [tagsInput, setTagsInput] = useState('');
  const [breakdown, setBreakdown] = useState<AITaskBreakdown | null>(null);
  const [breakingDown, setBreakingDown] = useState(false);
  const [applyingBreakdown, setApplyingBreakdown] = useState(false);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionedIds, setMentionedIds] = useState<number[]>([]);
  const [postingComment, setPostingComment] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [siblingTasks, setSiblingTasks] = useState<TaskItem[]>([]);
  const [isWatching, setIsWatching] = useState(false);
  const [watcherCount, setWatcherCount] = useState(0);
  const [watchingBusy, setWatchingBusy] = useState(false);

  const loadTaskBundle = useCallback(
    async (id: number) => {
      try {
        setError(null);
        const data = await apiFetch<TaskBundle>(`/api/tasks/${id}`);
        setBundle(data);
        setTitle(data.task.title);
        setDescription(data.task.description ?? '');
        setTagsInput((data.task.tags ?? []).join(', '));
        try {
          const proj = await apiFetch<{ tasks: TaskItem[] }>(`/api/projects/${data.task.projectId}/tasks`);
          setSiblingTasks(proj.tasks ?? []);
        } catch {
          setSiblingTasks([]);
        }
        try {
          const w = await apiFetch<{ watchers: { userId: number }[] }>(`/api/tasks/${id}/watchers`);
          const list = w.watchers ?? [];
          setWatcherCount(list.length);
          setIsWatching(list.some((x) => x.userId === currentUser.id));
        } catch {
          setWatcherCount(0);
          setIsWatching(false);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load task');
      } finally {
        setLoading(false);
      }
    },
    [currentUser.id],
  );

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
      .filter((m) => {
        const name = (m.fullName || '').toLowerCase();
        const email = (m.email || '').toLowerCase();
        return name.includes(q) || email.includes(q);
      })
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
      const res = await apiFetch<{ breakdown: AITaskBreakdown }>(`/api/tasks/${bundle.task.id}/ai-breakdown`, { method: 'POST' });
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
          const res = await apiFetch<{ subtasks: Subtask[] }>(`/api/tasks/${bundle.task.id}/subtasks`, {
            method: 'POST',
            body: JSON.stringify({ title: subTitle.trim() }),
          });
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
    const nextTags = tagsInput.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 12);
    await patchTask({ tags: nextTags });
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle || !newSubtaskTitle.trim()) return;
    try {
      const res = await apiFetch<{ subtasks: Subtask[] }>(`/api/tasks/${bundle.task.id}/subtasks`, {
        method: 'POST',
        body: JSON.stringify({ title: newSubtaskTitle.trim() }),
      });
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
      const res = await apiFetch<{ subtasks: Subtask[] }>(`/api/subtasks/${subId}`, { method: 'DELETE' });
      setBundle((prev) => (prev ? { ...prev, subtasks: res.subtasks } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete subtask');
    }
  };

  const handleCommentChange = (val: string) => {
    setCommentBody(val);
    const match = val.match(/(?:^|\s)@([^\s@]*)$/);
    setMentionQuery(match ? match[1] : null);
  };

  const insertMention = (member: Profile) => {
    const label = member.fullName || member.email.split('@')[0];
    setCommentBody(commentBody.replace(/@([^\s@]*)$/, `@${label} `));
    setMentionQuery(null);
    setMentionedIds((prev) => (prev.includes(member.id) ? prev : [...prev, member.id]));
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle || !commentBody.trim()) return;
    setPostingComment(true);
    try {
      const res = await apiFetch<{ comment: TaskComment }>(`/api/tasks/${bundle.task.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: commentBody.trim(), mentionedUserIds: mentionedIds }),
      });
      setCommentBody('');
      setMentionedIds([]);
      setMentionQuery(null);
      setBundle((prev) => (prev ? { ...prev, comments: [...prev.comments, res.comment] } : prev));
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
      setBundle((prev) => (prev ? { ...prev, comments: prev.comments.filter((c) => c.id !== commentId) } : prev));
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
      const res = await apiFetch<{ attachment: TaskAttachment }>(`/api/tasks/${bundle.task.id}/attachments`, {
        method: 'POST',
        body: formData,
      });
      setBundle((prev) => (prev ? { ...prev, attachments: [res.attachment, ...prev.attachments] } : prev));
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
        prev ? { ...prev, attachments: prev.attachments.filter((a) => a.id !== attachmentId) } : prev,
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

  const handleToggleWatch = async () => {
    if (!bundle) return;
    setWatchingBusy(true);
    try {
      if (isWatching) {
        await apiFetch(`/api/tasks/${bundle.task.id}/watchers/me`, { method: 'DELETE' });
        setIsWatching(false);
        setWatcherCount((c) => Math.max(0, c - 1));
      } else {
        await apiFetch(`/api/tasks/${bundle.task.id}/watchers`, { method: 'POST' });
        setIsWatching(true);
        setWatcherCount((c) => c + 1);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update watch');
    } finally {
      setWatchingBusy(false);
    }
  };

  const task = bundle?.task;
  const canDeleteTask =
    task &&
    (currentUser.role === 'admin' || currentUser.role === 'manager' || task.reporterId === currentUser.id);
  const totalSubtasks = bundle?.subtasks.length ?? 0;
  const completedSubtasks = bundle?.subtasks.filter((s) => s.isCompleted).length ?? 0;
  const subtaskPct = totalSubtasks > 0 ? Math.round((completedSubtasks / totalSubtasks) * 100) : 0;

  return (
    <TaskDetailView
      taskId={taskId}
      onClose={onClose}
      currentUser={currentUser}
      team={team}
      bundle={bundle}
      loading={loading}
      error={error}
      title={title}
      setTitle={setTitle}
      description={description}
      setDescription={setDescription}
      editingDescription={editingDescription}
      setEditingDescription={setEditingDescription}
      tagsInput={tagsInput}
      setTagsInput={setTagsInput}
      breakdown={breakdown}
      setBreakdown={setBreakdown}
      breakingDown={breakingDown}
      applyingBreakdown={applyingBreakdown}
      newSubtaskTitle={newSubtaskTitle}
      setNewSubtaskTitle={setNewSubtaskTitle}
      commentBody={commentBody}
      setCommentBody={setCommentBody}
      mentionQuery={mentionQuery}
      mentionCandidates={mentionCandidates}
      postingComment={postingComment}
      uploading={uploading}
      fileInputRef={fileInputRef}
      task={task}
      canDeleteTask={canDeleteTask}
      totalSubtasks={totalSubtasks}
      completedSubtasks={completedSubtasks}
      subtaskPct={subtaskPct}
      handleSmartBreakdown={handleSmartBreakdown}
      handleApplyBreakdown={handleApplyBreakdown}
      handleSaveDescription={handleSaveDescription}
      handleSaveTitle={handleSaveTitle}
      handleSaveTags={handleSaveTags}
      handleAddSubtask={handleAddSubtask}
      handleToggleSubtask={handleToggleSubtask}
      handleDeleteSubtask={handleDeleteSubtask}
      handleCommentChange={handleCommentChange}
      insertMention={insertMention}
      handlePostComment={handlePostComment}
      handleDeleteComment={handleDeleteComment}
      handleUploadFile={handleUploadFile}
      handleDeleteAttachment={handleDeleteAttachment}
      handleDeleteTask={handleDeleteTask}
      patchTask={patchTask}
      siblingTasks={siblingTasks}
      isWatching={isWatching}
      watcherCount={watcherCount}
      watchingBusy={watchingBusy}
      onToggleWatch={() => void handleToggleWatch()}
    />
  );
}
