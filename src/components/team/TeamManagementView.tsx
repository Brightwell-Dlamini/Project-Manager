import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Download, MailPlus, Plus, Shield, Trash2, UserCheck, UserX, X } from 'lucide-react';
import { apiDownload, apiFetch } from '../../lib/api';
import { formatShortDate, cn } from '../../lib/utils';
import type { Invitation, Profile, UserRole, WorkspaceSettings } from '../../types/domain';
import { Avatar, Button, Input, Select } from '../ui/Primitives';

const DEFAULT_DEPARTMENTS = ['IT', 'Product', 'Design', 'Operations', 'Marketing', 'Finance', 'Leadership'];

export function TeamManagementView({
  currentUser,
  team,
  onTeamUpdated,
}: {
  currentUser: Profile;
  team: Profile[];
  onTeamUpdated: () => void;
}) {
  const isAdmin = currentUser.role === 'admin';
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [settings, setSettings] = useState<WorkspaceSettings | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('member');
  const [inviteDept, setInviteDept] = useState('IT');
  const [departments, setDepartments] = useState<string[]>(DEFAULT_DEPARTMENTS);
  const [deptInput, setDeptInput] = useState('');
  const [domainsInput, setDomainsInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadAdminData = async () => {
    if (!isAdmin) return;
    try {
      const data = await apiFetch<{ invitations: Invitation[]; settings: WorkspaceSettings }>(
        '/api/invitations',
      );
      setInvitations(data.invitations);
      setSettings(data.settings);
      setDomainsInput(data.settings.allowedDomains.join(', '));
      const depts = (data.settings as WorkspaceSettings & { departments?: string[] }).departments;
      if (Array.isArray(depts) && depts.length > 0) {
        setDepartments(depts);
        setInviteDept((prev) => (depts.includes(prev) ? prev : depts[0]));
      }
    } catch {
      // Ignore if not admin
    }
  };

  useEffect(() => {
    void loadAdminData();
  }, [isAdmin]);

  const departmentBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const member of team) {
      if (!member.isActive) continue;
      const dept = member.department || 'General';
      counts.set(dept, (counts.get(dept) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [team]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiFetch('/api/invitations', {
        method: 'POST',
        body: JSON.stringify({
          email: inviteEmail,
          role: inviteRole,
          department: inviteDept,
        }),
      });
      setInviteEmail('');
      setSuccessMsg(`Invitation prepared for ${inviteEmail}. They can now sign in with Google or email.`);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to invite teammate');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeInvite = async (id: number) => {
    setError(null);
    try {
      await apiFetch(`/api/invitations/${id}`, { method: 'DELETE' });
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke invitation');
    }
  };

  const handleUpdateMember = async (
    userId: number,
    patch: { role?: UserRole; department?: string; isActive?: boolean },
  ) => {
    setError(null);
    try {
      await apiFetch(`/api/team/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      onTeamUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update member');
    }
  };

  const handleSaveAccessPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const allowedDomains = domainsInput
        .split(',')
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean);
      const cleanedDepartments = departments
        .map((d) => d.trim())
        .filter(Boolean)
        .filter((d, i, arr) => arr.findIndex((x) => x.toLowerCase() === d.toLowerCase()) === i);
      if (cleanedDepartments.length === 0) {
        setError('Keep at least one department.');
        setBusy(false);
        return;
      }
      const res = await apiFetch<{ settings: WorkspaceSettings }>('/api/workspace-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          requireInvite: settings.requireInvite,
          allowedDomains,
          departments: cleanedDepartments,
        }),
      });
      setSettings(res.settings);
      const nextDepts =
        Array.isArray(res.settings.departments) && res.settings.departments.length > 0
          ? res.settings.departments
          : cleanedDepartments;
      setDepartments(nextDepts);
      setInviteDept((prev) => (nextDepts.includes(prev) ? prev : nextDepts[0]));
      setSuccessMsg('Workspace access policy and departments updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update access policy');
    } finally {
      setBusy(false);
    }
  };

  const handleAddDepartment = () => {
    const name = deptInput.trim();
    if (!name) return;
    if (departments.some((d) => d.toLowerCase() === name.toLowerCase())) {
      setError(`Department "${name}" already exists.`);
      return;
    }
    setError(null);
    setDepartments((prev) => [...prev, name]);
    setDeptInput('');
  };

  const handleRemoveDepartment = (name: string) => {
    if (departments.length <= 1) {
      setError('Keep at least one department.');
      return;
    }
    setError(null);
    setDepartments((prev) => prev.filter((d) => d !== name));
    setInviteDept((prev) => (prev === name ? departments.find((d) => d !== name) || 'IT' : prev));
  };

  const handleExportActivity = async () => {
    setError(null);
    try {
      await apiDownload(
        '/api/admin/activity-export?limit=1000',
        `sm3-flow-activity-${new Date().toISOString().slice(0, 10)}.csv`,
      );
      setSuccessMsg('Activity export downloaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export activity');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-6 sm:space-y-8"
    >
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          {successMsg}
        </div>
      )}

      <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-stone-200/80 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                SM3 Team Directory
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {team.length} {team.length === 1 ? 'member' : 'members'} registered
              </p>
            </div>
            <div className="flex items-center gap-2">
              {isAdmin && (
                <Button size="sm" variant="secondary" onClick={() => void handleExportActivity()}>
                  <Download className="h-3.5 w-3.5" />
                  Export activity
                </Button>
              )}
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 capitalize">
                <Shield className="h-3.5 w-3.5 text-[#C59436]" />
                <span>{currentUser.role}</span>
              </div>
            </div>
          </div>

          {departmentBreakdown.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-1">
              {departmentBreakdown.map(([dept, count]) => (
                <span key={dept}>
                  {dept}{' '}
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                    {count}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="md:hidden divide-y divide-stone-100 dark:divide-slate-800">
          {team.map((member) => {
            const isSelf = member.id === currentUser.id;
            return (
              <div key={member.id} className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      name={member.fullName || member.email}
                      avatarUrl={member.avatarUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {member.fullName || member.email}
                        {isSelf && <span className="ml-1.5 text-xs text-slate-500">(You)</span>}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {member.email}
                      </div>
                    </div>
                  </div>
                  <span
                    className={cn(
                      'text-xs font-medium shrink-0',
                      member.isActive
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400',
                    )}
                  >
                    {member.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>

                {isAdmin ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Select
                      value={departments.includes(member.department) ? member.department : member.department || 'IT'}
                      onChange={(e) =>
                        handleUpdateMember(member.id, { department: e.target.value })
                      }
                      className="text-xs"
                    >
                      {!departments.includes(member.department) && member.department && (
                        <option value={member.department}>{member.department}</option>
                      )}
                      {departments.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </Select>
                    <Select
                      value={member.role}
                      disabled={isSelf}
                      onChange={(e) =>
                        handleUpdateMember(member.id, { role: e.target.value as UserRole })
                      }
                      className="text-xs capitalize"
                    >
                      <option value="admin">Admin</option>
                      <option value="manager">Manager</option>
                      <option value="member">Member</option>
                      <option value="client">Client</option>
                    </Select>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                    {member.department} · {member.role}
                  </div>
                )}

                {isAdmin && !isSelf && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="w-full justify-center"
                    onClick={() => handleUpdateMember(member.id, { isActive: !member.isActive })}
                  >
                    {member.isActive ? (
                      <>
                        <UserX className="h-3.5 w-3.5" />
                        Deactivate Access
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-3.5 w-3.5" />
                        Reactivate Access
                      </>
                    )}
                  </Button>
                )}
              </div>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-stone-200/80 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-5">Employee</th>
                <th className="py-2.5 px-4">Department</th>
                <th className="py-2.5 px-4">Role</th>
                <th className="py-2.5 px-4">Status</th>
                {isAdmin && <th className="py-2.5 px-5 text-right">Access</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-slate-800 text-sm">
              {team.map((member) => {
                const isSelf = member.id === currentUser.id;
                return (
                  <tr key={member.id} className="hover:bg-stone-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-5">
                      <div className="flex items-center gap-3">
                        <Avatar
                          name={member.fullName || member.email}
                          avatarUrl={member.avatarUrl}
                          size="sm"
                        />
                        <div>
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {member.fullName || member.email}
                            {isSelf && (
                              <span className="ml-2 text-xs font-normal text-slate-500">
                                (You)
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {member.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      {isAdmin ? (
                        <Select
                          value={member.department}
                          onChange={(e) =>
                            handleUpdateMember(member.id, { department: e.target.value })
                          }
                          className="w-36 py-1 text-xs"
                        >
                          {!departments.includes(member.department) && member.department && (
                            <option value={member.department}>{member.department}</option>
                          )}
                          {departments.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <span className="text-slate-700 dark:text-slate-300 text-xs">
                          {member.department}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {isAdmin ? (
                        <Select
                          value={member.role}
                          disabled={isSelf}
                          onChange={(e) =>
                            handleUpdateMember(member.id, { role: e.target.value as UserRole })
                          }
                          className="w-28 py-1 text-xs capitalize"
                        >
                          <option value="admin">Admin</option>
                          <option value="manager">Manager</option>
                          <option value="member">Member</option>
                          <option value="client">Client</option>
                        </Select>
                      ) : (
                        <span className="text-xs capitalize text-slate-700 dark:text-slate-300">
                          {member.role}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium">
                      <span
                        className={cn(
                          member.isActive
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400',
                        )}
                      >
                        {member.isActive ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-5 text-right">
                        {!isSelf && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              handleUpdateMember(member.id, { isActive: !member.isActive })
                            }
                          >
                            {member.isActive ? (
                              <>
                                <UserX className="h-3.5 w-3.5" />
                                Deactivate
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5" />
                                Reactivate
                              </>
                            )}
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Invite Teammate
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pre-assign a role and department before they sign in. Use Client for external users who only need the project portal.
              </p>
            </div>

            <form onSubmit={handleInvite} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Work Email
                </label>
                <Input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="teammate@company.com"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Role
                  </label>
                  <Select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as UserRole)}
                  >
                    <option value="member">Member</option>
                    <option value="manager">Manager</option>
                    <option value="admin">Admin</option>
                    <option value="client">Client</option>
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Department
                  </label>
                  <Select value={inviteDept} onChange={(e) => setInviteDept(e.target.value)}>
                    {departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <Button type="submit" disabled={busy} className="w-full sm:w-auto">
                <MailPlus className="h-4 w-4" />
                Send Invitation
              </Button>
            </form>

            {invitations.length > 0 && (
              <div className="pt-4 border-t border-stone-200/80 dark:border-slate-800 space-y-2">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Pending invitations
                </h3>
                {invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/80 dark:border-slate-800 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {inv.email}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                        {inv.role} · {inv.department} · expires {formatShortDate(inv.expiresAt)}
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => handleRevokeInvite(inv.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Workspace Access Policy
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Control who can join this workspace.
              </p>
            </div>

            {settings && (
              <form onSubmit={handleSaveAccessPolicy} className="space-y-4">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.requireInvite}
                    onChange={(e) =>
                      setSettings({ ...settings, requireInvite: e.target.checked })
                    }
                    className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-[#C59436]"
                  />
                  <span>
                    <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">
                      Require invitation
                    </span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      New users need a pending invite (or an allowed domain).
                    </span>
                  </span>
                </label>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Allowed email domains (optional)
                  </label>
                  <Input
                    value={domainsInput}
                    onChange={(e) => setDomainsInput(e.target.value)}
                    placeholder="company.com, partner.co.sz"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Comma-separated. Leave empty to allow any domain.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Departments
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {departments.map((d) => (
                      <span
                        key={d}
                        className="inline-flex items-center gap-1 rounded-full border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-800/60 px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200"
                      >
                        {d}
                        <button
                          type="button"
                          onClick={() => handleRemoveDepartment(d)}
                          className="rounded-full p-0.5 text-slate-500 hover:bg-stone-200 hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                          aria-label={`Remove ${d}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Input
                      value={deptInput}
                      onChange={(e) => setDeptInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddDepartment();
                        }
                      }}
                      placeholder="Add department (e.g. Legal)"
                      className="flex-1"
                    />
                    <Button type="button" variant="secondary" onClick={handleAddDepartment}>
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </Button>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Used for invites and member department dropdowns. Save to persist.
                  </p>
                </div>

                <Button type="submit" disabled={busy}>
                  Save Access Policy
                </Button>
              </form>
            )}
          </section>
        </div>
      )}
    </motion.div>
  );
}
