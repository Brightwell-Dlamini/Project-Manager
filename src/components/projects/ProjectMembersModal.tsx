import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../lib/api';
import type { Profile, Project } from '../../types/domain';
import { Avatar, Button, Modal, Select } from '../ui/Primitives';

type ProjectRole = 'lead' | 'contributor' | 'viewer' | 'client';

export function ProjectMembersModal({
  open,
  onClose,
  project,
  team,
  onUpdated,
}: {
  open: boolean;
  onClose: () => void;
  project: Project;
  team: Profile[];
  onUpdated: (project: Project) => void;
}) {
  const [assignments, setAssignments] = useState<Map<number, ProjectRole>>(new Map());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const map = new Map<number, ProjectRole>();
    project.members?.forEach((m) => {
      map.set(m.userId, m.projectRole);
    });
    setAssignments(map);
  }, [open, project]);

  const activeTeam = useMemo(() => team.filter((u) => u.isActive), [team]);
  const clientUsers = useMemo(
    () => activeTeam.filter((u) => u.role === 'client'),
    [activeTeam],
  );
  const staffUsers = useMemo(
    () => activeTeam.filter((u) => u.role !== 'client'),
    [activeTeam],
  );

  const toggleUser = (user: Profile) => {
    setAssignments((prev) => {
      const next = new Map(prev);
      if (next.has(user.id)) {
        next.delete(user.id);
      } else {
        next.set(user.id, user.role === 'client' ? 'client' : 'contributor');
      }
      return next;
    });
  };

  const setRole = (userId: number, role: ProjectRole) => {
    setAssignments((prev) => {
      const next = new Map(prev);
      next.set(userId, role);
      return next;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const members = Array.from(assignments.entries()).map(([userId, projectRole]) => ({
        userId,
        projectRole,
      }));
      const res = await apiFetch<{ project: Project }>(`/api/projects/${project.id}/members`, {
        method: 'PUT',
        body: JSON.stringify({ members }),
      });
      onUpdated(res.project);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update members');
    } finally {
      setSaving(false);
    }
  };

  const renderRow = (member: Profile) => {
    const assignedRole = assignments.get(member.id);
    const isAssigned = assignedRole !== undefined;
    const isClientUser = member.role === 'client';
    return (
      <div key={member.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
        <label className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1">
          <input
            type="checkbox"
            checked={isAssigned}
            onChange={() => toggleUser(member)}
            className="h-4 w-4 rounded border-stone-300 dark:border-stone-700 accent-[#C59436] text-[#C59436] focus:ring-[#C59436]"
          />
          <Avatar name={member.fullName || member.email} avatarUrl={member.avatarUrl} size="sm" />
          <div className="min-w-0">
            <div className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">
              {member.fullName || member.email}
            </div>
            <div className="text-xs text-stone-500 dark:text-stone-400 truncate">
              {isClientUser ? 'Client user' : member.department} · {member.role}
            </div>
          </div>
        </label>

        {isAssigned && (
          <Select
            value={assignedRole}
            onChange={(e) => setRole(member.id, e.target.value as ProjectRole)}
            className="w-32 py-1 text-xs"
          >
            {isClientUser ? (
              <>
                <option value="client">Client</option>
                <option value="viewer">Viewer</option>
              </>
            ) : (
              <>
                <option value="lead">Lead</option>
                <option value="contributor">Contributor</option>
                <option value="viewer">Viewer</option>
                <option value="client">Client</option>
              </>
            )}
          </Select>
        )}
      </div>
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Manage Project Team"
      description={`Staff and client users who can access ${project.title}. Clients only see client-visible work in the portal.`}
    >
      <form onSubmit={handleSave} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="rounded-lg border border-stone-200/80 dark:border-stone-800 overflow-hidden">
          <div className="px-3 py-2 bg-stone-50 dark:bg-stone-900/50 border-b border-stone-200/80 dark:border-stone-800">
            <p className="text-xs font-medium text-stone-700 dark:text-stone-300">Client portal users</p>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
              Tick a client to grant portal access. Create client accounts under Team (role: Client) first.
            </p>
          </div>
          <div className="max-h-40 overflow-y-auto divide-y divide-stone-100 dark:divide-stone-800/80">
            {clientUsers.length === 0 ? (
              <p className="px-3 py-3 text-xs text-stone-500 dark:text-stone-400">
                No client users yet. In Team, invite or set a member role to Client, then return here.
              </p>
            ) : (
              clientUsers.map(renderRow)
            )}
          </div>
        </div>

        <div className="rounded-lg border border-stone-200/80 dark:border-stone-800 overflow-hidden">
          <div className="px-3 py-2 bg-stone-50 dark:bg-stone-900/50 border-b border-stone-200/80 dark:border-stone-800">
            <p className="text-xs font-medium text-stone-700 dark:text-stone-300">Staff</p>
          </div>
          <div className="max-h-48 overflow-y-auto divide-y divide-stone-100 dark:divide-stone-800/80">
            {staffUsers.map(renderRow)}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving...' : 'Save Team'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
