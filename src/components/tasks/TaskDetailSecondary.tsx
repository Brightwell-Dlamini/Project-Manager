import React from 'react';
import {
  CheckSquare,
  Download,
  History,
  Loader2,
  MessageSquare,
  Paperclip,
  Plus,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiDownload } from '../../lib/api';
import { formatDateTime, formatFileSize, cn } from '../../lib/utils';
import type {
  ActivityLog,
  Profile,
  Subtask,
  TaskAttachment,
  TaskComment,
  TaskItem,
} from '../../types/domain';
import { Avatar, Button, Input } from '../ui/Primitives';
import { MentionHighlightedText, formatAuditMessage } from './taskDetailHelpers';

export function TaskDetailSecondary({
  task,
  bundle,
  totalSubtasks,
  completedSubtasks,
  subtaskPct,
  newSubtaskTitle,
  setNewSubtaskTitle,
  handleAddSubtask,
  handleToggleSubtask,
  handleDeleteSubtask,
  fileInputRef,
  uploading,
  handleUploadFile,
  handleDeleteAttachment,
  commentBody,
  handleCommentChange,
  mentionQuery,
  mentionCandidates,
  insertMention,
  handlePostComment,
  postingComment,
  handleDeleteComment,
  currentUser,
  team,
}: {
  task: TaskItem;
  bundle: {
    task: TaskItem;
    subtasks: Subtask[];
    comments: TaskComment[];
    attachments: TaskAttachment[];
    activity: ActivityLog[];
  };
  totalSubtasks: number;
  completedSubtasks: number;
  subtaskPct: number;
  newSubtaskTitle: string;
  setNewSubtaskTitle: (v: string) => void;
  handleAddSubtask: (e: React.FormEvent) => void;
  handleToggleSubtask: (sub: Subtask) => void;
  handleDeleteSubtask: (subId: number) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  uploading: boolean;
  handleUploadFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleDeleteAttachment: (attachmentId: number) => void;
  commentBody: string;
  handleCommentChange: (val: string) => void;
  mentionQuery: string | null;
  mentionCandidates: Profile[];
  insertMention: (member: Profile) => void;
  handlePostComment: (e: React.FormEvent) => void;
  postingComment: boolean;
  handleDeleteComment: (commentId: number) => void;
  currentUser: Profile;
  team: Profile[];
}) {
  return (
    <>
      {/* Subtasks */}
      <div className="pt-4 border-t border-stone-200/80 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <CheckSquare className="h-3.5 w-3.5 text-[#C59436]" />
            Subtasks
            {totalSubtasks > 0 && (
              <span className="font-normal text-slate-400">
                {completedSubtasks}/{totalSubtasks} ({subtaskPct}%)
              </span>
            )}
          </div>
        </div>
        {totalSubtasks > 0 && (
          <div className="h-1.5 rounded-full bg-stone-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-[#C59436] transition-all" style={{ width: `${subtaskPct}%` }} />
          </div>
        )}
        <ul className="space-y-1.5">
          {bundle.subtasks.map((sub) => (
            <li key={sub.id} className="flex items-center gap-2 group">
              <button
                type="button"
                onClick={() => void handleToggleSubtask(sub)}
                className={cn(
                  'h-4 w-4 rounded border flex items-center justify-center shrink-0 cursor-pointer',
                  sub.isCompleted
                    ? 'bg-[#C59436] border-[#C59436] text-white'
                    : 'border-stone-300 dark:border-slate-600',
                )}
                aria-label={sub.isCompleted ? 'Mark incomplete' : 'Mark complete'}
              >
                {sub.isCompleted && <CheckSquare className="h-3 w-3" />}
              </button>
              <span
                className={cn(
                  'flex-1 text-xs',
                  sub.isCompleted
                    ? 'line-through text-slate-400'
                    : 'text-slate-700 dark:text-slate-200',
                )}
              >
                {sub.title}
              </span>
              <button
                type="button"
                onClick={() => void handleDeleteSubtask(sub.id)}
                className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                aria-label="Delete subtask"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={handleAddSubtask} className="flex gap-2">
          <Input
            value={newSubtaskTitle}
            onChange={(e) => setNewSubtaskTitle(e.target.value)}
            placeholder="Add a subtask..."
            className="text-xs flex-1"
          />
          <Button type="submit" size="sm" variant="secondary" disabled={!newSubtaskTitle.trim()}>
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </form>
      </div>

      {/* Attachments */}
      <div className="pt-4 border-t border-stone-200/80 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Paperclip className="h-3.5 w-3.5 text-[#C59436]" />
            Attachments
          </div>
          <div>
            <input ref={fileInputRef} type="file" className="hidden" onChange={handleUploadFile} />
            <Button
              size="sm"
              variant="secondary"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              Upload
            </Button>
          </div>
        </div>
        <ul className="space-y-2">
          {bundle.attachments.map((att) => (
            <li
              key={att.id}
              className="flex items-center gap-2 rounded-lg border border-stone-200/80 dark:border-slate-800 px-3 py-2"
            >
              <Paperclip className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">{att.fileName}</div>
                <div className="text-[10px] text-slate-400">{formatFileSize(att.fileSize)}</div>
              </div>
              <button
                type="button"
                onClick={() => void apiDownload(`/api/attachments/${att.id}/download`, att.fileName)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Download"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteAttachment(att.id)}
                className="p-1.5 text-slate-400 hover:text-red-500 cursor-pointer"
                aria-label="Delete attachment"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
          {bundle.attachments.length === 0 && (
            <p className="text-xs text-slate-400">No attachments yet.</p>
          )}
        </ul>
      </div>

      {/* Comments */}
      <div className="pt-4 border-t border-stone-200/80 dark:border-slate-800 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <MessageSquare className="h-3.5 w-3.5 text-[#C59436]" />
          Comments
        </div>
        <ul className="space-y-3">
          {bundle.comments.map((c) => (
            <li key={c.id} className="flex gap-2.5">
              <Avatar name={c.authorName || c.authorEmail || 'User'} size="sm" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {c.authorName || c.authorEmail}
                  </span>
                  <span className="text-slate-400">{formatDateTime(c.createdAt)}</span>
                  {(currentUser.role === 'admin' || c.authorId === currentUser.id) && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteComment(c.id)}
                      className="ml-auto text-slate-400 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
                <div className="text-xs text-slate-700 dark:text-slate-300 mt-0.5">
                  <MentionHighlightedText text={c.body} />
                </div>
              </div>
            </li>
          ))}
        </ul>
        <form onSubmit={handlePostComment} className="relative space-y-2">
          <Input
            value={commentBody}
            onChange={(e) => handleCommentChange(e.target.value)}
            placeholder="Write a comment... use @ to mention"
            className="text-xs"
          />
          {mentionQuery !== null && mentionCandidates.length > 0 && (
            <div className="absolute z-10 left-0 right-0 bottom-full mb-1 rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#11161F] shadow-lg max-h-40 overflow-y-auto">
              {mentionCandidates.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => insertMention(m)}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-stone-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {m.fullName || m.email}
                </button>
              ))}
            </div>
          )}
          <div className="flex justify-end">
            <Button type="submit" size="sm" variant="accent" disabled={postingComment || !commentBody.trim()}>
              {postingComment ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Post
            </Button>
          </div>
        </form>
      </div>

      {/* Activity */}
      <div className="pt-4 border-t border-stone-200/80 dark:border-slate-800 space-y-3 pb-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <History className="h-3.5 w-3.5 text-[#C59436]" />
          Activity
        </div>
        <div className="space-y-2">
          {bundle.activity.map((log) => (
            <div key={log.id} className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-700 dark:text-slate-300 shrink-0">
                {log.actorName || 'System'}
              </span>
              <span className="flex-1">{formatAuditMessage(log, team)}</span>
              <span className="shrink-0 tabular-nums">{formatDateTime(log.createdAt)}</span>
            </div>
          ))}
          {bundle.activity.length === 0 && (
            <p className="text-xs text-slate-400">No activity yet.</p>
          )}
        </div>
      </div>
    </>
  );
}
