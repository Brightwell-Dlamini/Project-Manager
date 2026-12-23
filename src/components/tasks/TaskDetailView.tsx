import React from 'react';
import { motion } from 'motion/react';
import {
  Loader2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AITaskBreakdown,
  ActivityLog,
  Profile,
  Subtask,
  TaskAttachment,
  TaskComment,
  TaskItem,
} from '../../types/domain';
import { Button } from '../ui/Primitives';
import { TaskDetailPrimary } from './TaskDetailPrimary';
import { TaskDetailSecondary } from './TaskDetailSecondary';

export function TaskDetailView({
  taskId,
  onClose,
  currentUser,
  team,
  bundle,
  loading,
  error,
  title,
  setTitle,
  description,
  setDescription,
  editingDescription,
  setEditingDescription,
  tagsInput,
  setTagsInput,
  breakdown,
  setBreakdown,
  breakingDown,
  applyingBreakdown,
  newSubtaskTitle,
  setNewSubtaskTitle,
  commentBody,
  setCommentBody,
  mentionQuery,
  mentionCandidates,
  postingComment,
  uploading,
  fileInputRef,
  task,
  canDeleteTask,
  totalSubtasks,
  completedSubtasks,
  subtaskPct,
  handleSmartBreakdown,
  handleApplyBreakdown,
  handleSaveDescription,
  handleSaveTitle,
  handleSaveTags,
  handleAddSubtask,
  handleToggleSubtask,
  handleDeleteSubtask,
  handleCommentChange,
  insertMention,
  handlePostComment,
  handleDeleteComment,
  handleUploadFile,
  handleDeleteAttachment,
  handleDeleteTask,
  patchTask,
  siblingTasks = [],
  isWatching = false,
  watcherCount = 0,
  watchingBusy = false,
  onToggleWatch,
}: {
  taskId: number;
  onClose: () => void;
  currentUser: Profile;
  team: Profile[];
  bundle: {
    task: TaskItem;
    subtasks: Subtask[];
    comments: TaskComment[];
    attachments: TaskAttachment[];
    activity: ActivityLog[];
  } | null;
  loading: boolean;
  error: string | null;
  title: string;
  setTitle: (v: string) => void;
  description: string;
  setDescription: (v: string) => void;
  editingDescription: boolean;
  setEditingDescription: (v: boolean) => void;
  tagsInput: string;
  setTagsInput: (v: string) => void;
  breakdown: AITaskBreakdown | null;
  setBreakdown: (v: AITaskBreakdown | null) => void;
  breakingDown: boolean;
  applyingBreakdown: boolean;
  newSubtaskTitle: string;
  setNewSubtaskTitle: (v: string) => void;
  commentBody: string;
  setCommentBody: (v: string) => void;
  mentionQuery: string | null;
  mentionCandidates: Profile[];
  postingComment: boolean;
  uploading: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  task: TaskItem | undefined;
  canDeleteTask: boolean | null | undefined;
  totalSubtasks: number;
  completedSubtasks: number;
  subtaskPct: number;
  handleSmartBreakdown: () => void;
  handleApplyBreakdown: (mode: 'all' | 'description' | 'subtasks') => void;
  handleSaveDescription: () => void;
  handleSaveTitle: () => void;
  handleSaveTags: () => void;
  handleAddSubtask: (e: React.FormEvent) => void;
  handleToggleSubtask: (sub: Subtask) => void;
  handleDeleteSubtask: (subId: number) => void;
  handleCommentChange: (val: string) => void;
  insertMention: (member: Profile) => void;
  handlePostComment: (e: React.FormEvent) => void;
  handleDeleteComment: (commentId: number) => void;
  handleUploadFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleDeleteAttachment: (attachmentId: number) => void;
  handleDeleteTask: () => void;
  patchTask: (patch: Record<string, unknown>) => Promise<void>;
  siblingTasks?: TaskItem[];
  isWatching?: boolean;
  watcherCount?: number;
  watchingBusy?: boolean;
  onToggleWatch?: () => void;
}) {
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
        <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b border-stone-200/80 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">#{taskId}</span>
            {task?.projectTitle && (
              <span className="text-xs text-slate-500 dark:text-slate-400 truncate">{task.projectTitle}</span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {task && (
              <Button size="sm" variant="accent" disabled={breakingDown} onClick={handleSmartBreakdown}>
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
              <TaskDetailPrimary
                title={title}
                setTitle={setTitle}
                handleSaveTitle={handleSaveTitle}
                breakdown={breakdown}
                setBreakdown={setBreakdown}
                applyingBreakdown={applyingBreakdown}
                handleApplyBreakdown={handleApplyBreakdown}
                task={task}
                patchTask={patchTask}
                tagsInput={tagsInput}
                setTagsInput={setTagsInput}
                handleSaveTags={handleSaveTags}
                description={description}
                setDescription={setDescription}
                editingDescription={editingDescription}
                setEditingDescription={setEditingDescription}
                handleSaveDescription={handleSaveDescription}
                team={team}
                siblingTasks={siblingTasks}
              />
              <TaskDetailSecondary
                task={task}
                bundle={bundle}
                totalSubtasks={totalSubtasks}
                completedSubtasks={completedSubtasks}
                subtaskPct={subtaskPct}
                newSubtaskTitle={newSubtaskTitle}
                setNewSubtaskTitle={setNewSubtaskTitle}
                handleAddSubtask={handleAddSubtask}
                handleToggleSubtask={handleToggleSubtask}
                handleDeleteSubtask={handleDeleteSubtask}
                fileInputRef={fileInputRef}
                uploading={uploading}
                handleUploadFile={handleUploadFile}
                handleDeleteAttachment={handleDeleteAttachment}
                commentBody={commentBody}
                handleCommentChange={handleCommentChange}
                mentionQuery={mentionQuery}
                mentionCandidates={mentionCandidates}
                insertMention={insertMention}
                handlePostComment={handlePostComment}
                postingComment={postingComment}
                handleDeleteComment={handleDeleteComment}
                currentUser={currentUser}
                team={team}
                isWatching={isWatching}
                watcherCount={watcherCount}
                watchingBusy={watchingBusy}
                onToggleWatch={onToggleWatch}
              />
            </>
          )}
        </div>
      </motion.aside>
    </div>
  );
}
