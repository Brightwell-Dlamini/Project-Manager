import React from 'react';
import type { ActivityLog, Profile } from '../../types/domain';

export function SafeMarkdown({ text }: { text: string }) {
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

export function MentionHighlightedText({ text }: { text: string }) {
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

export function formatAuditMessage(log: ActivityLog, team: Profile[]): string {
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
