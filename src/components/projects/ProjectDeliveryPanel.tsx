import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Loader2,
  Megaphone,
  Plus,
  Scale,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { cn, formatShortDate } from '../../lib/utils';
import type {
  Profile,
  ProjectDecision,
  ProjectRisk,
  ProjectUpdate,
} from '../../types/domain';
import { Button, Input, Select } from '../ui/Primitives';

type DeliveryTab = 'updates' | 'risks' | 'decisions';

export function ProjectDeliveryPanel({
  projectId,
  currentUser,
  team,
}: {
  projectId: number;
  currentUser: Profile;
  team: Profile[];
}) {
  const [tab, setTab] = useState<DeliveryTab>('updates');
  const [updates, setUpdates] = useState<ProjectUpdate[]>([]);
  const [risks, setRisks] = useState<ProjectRisk[]>([]);
  const [decisions, setDecisions] = useState<ProjectDecision[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Update form
  const [uTitle, setUTitle] = useState('');
  const [uBody, setUBody] = useState('');
  const [uPublished, setUPublished] = useState(true);

  // Risk form
  const [rTitle, setRTitle] = useState('');
  const [rDesc, setRDesc] = useState('');
  const [rSeverity, setRSeverity] = useState<ProjectRisk['severity']>('medium');
  const [rOwnerId, setROwnerId] = useState('');

  // Decision form
  const [dTitle, setDTitle] = useState('');
  const [dBody, setDBody] = useState('');
  const [dDate, setDDate] = useState(() => new Date().toISOString().slice(0, 10));

  const canWrite =
    currentUser.role === 'admin' ||
    currentUser.role === 'manager' ||
    currentUser.role === 'member';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [u, r, d] = await Promise.all([
        apiFetch<{ updates: ProjectUpdate[] }>(`/api/projects/${projectId}/updates`),
        apiFetch<{ risks: ProjectRisk[] }>(`/api/projects/${projectId}/risks`),
        apiFetch<{ decisions: ProjectDecision[] }>(`/api/projects/${projectId}/decisions`),
      ]);
      setUpdates(u.updates ?? []);
      setRisks(r.risks ?? []);
      setDecisions(d.decisions ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load delivery data');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const createUpdate = async () => {
    if (!uTitle.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/projects/${projectId}/updates`, {
        method: 'POST',
        body: JSON.stringify({
          title: uTitle.trim(),
          body: uBody.trim(),
          isPublished: uPublished,
        }),
      });
      setUTitle('');
      setUBody('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create update');
    } finally {
      setBusy(false);
    }
  };

  const togglePublish = async (id: number, isPublished: boolean) => {
    setBusy(true);
    try {
      await apiFetch(`/api/project-updates/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPublished: !isPublished }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update');
    } finally {
      setBusy(false);
    }
  };

  const deleteUpdate = async (id: number) => {
    setBusy(true);
    try {
      await apiFetch(`/api/project-updates/${id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete');
    } finally {
      setBusy(false);
    }
  };

  const createRisk = async () => {
    if (!rTitle.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/projects/${projectId}/risks`, {
        method: 'POST',
        body: JSON.stringify({
          title: rTitle.trim(),
          description: rDesc.trim() || null,
          severity: rSeverity,
          ownerId: rOwnerId ? Number(rOwnerId) : null,
        }),
      });
      setRTitle('');
      setRDesc('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create risk');
    } finally {
      setBusy(false);
    }
  };

  const setRiskStatus = async (id: number, status: ProjectRisk['status']) => {
    setBusy(true);
    try {
      await apiFetch(`/api/project-risks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update risk');
    } finally {
      setBusy(false);
    }
  };

  const deleteRisk = async (id: number) => {
    setBusy(true);
    try {
      await apiFetch(`/api/project-risks/${id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete');
    } finally {
      setBusy(false);
    }
  };

  const createDecision = async () => {
    if (!dTitle.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/projects/${projectId}/decisions`, {
        method: 'POST',
        body: JSON.stringify({
          title: dTitle.trim(),
          body: dBody.trim(),
          decidedOn: dDate,
        }),
      });
      setDTitle('');
      setDBody('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create decision');
    } finally {
      setBusy(false);
    }
  };

  const deleteDecision = async (id: number) => {
    setBusy(true);
    try {
      await apiFetch(`/api/project-decisions/${id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete');
    } finally {
      setBusy(false);
    }
  };

  const severityColor: Record<string, string> = {
    low: 'text-slate-500',
    medium: 'text-amber-600',
    high: 'text-orange-600',
    critical: 'text-red-600',
  };

  return (
    <div className="rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Delivery</h3>
        <div className="flex gap-1 p-1 rounded-xl bg-stone-100 dark:bg-slate-800/80">
          {(
            [
              { id: 'updates' as const, label: 'Updates', icon: Megaphone },
              { id: 'risks' as const, label: 'Risks', icon: AlertTriangle },
              { id: 'decisions' as const, label: 'Decisions', icon: Scale },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition cursor-pointer',
                tab === t.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
              )}
            >
              <t.icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300 px-3 py-2 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-slate-400 text-sm justify-center">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      ) : (
        <>
          {tab === 'updates' && (
            <div className="space-y-4">
              {canWrite && (
                <div className="rounded-xl border border-stone-100 dark:border-slate-800 p-3 space-y-2">
                  <Input
                    placeholder="Update title"
                    value={uTitle}
                    onChange={(e) => setUTitle(e.target.value)}
                  />
                  <textarea
                    className="w-full rounded-lg border border-stone-200 dark:border-slate-700 bg-transparent px-3 py-2 text-sm min-h-[72px]"
                    placeholder="What changed? Clients see this when published."
                    value={uBody}
                    onChange={(e) => setUBody(e.target.value)}
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={uPublished}
                        onChange={(e) => setUPublished(e.target.checked)}
                      />
                      Publish to client portal
                    </label>
                    <Button size="sm" disabled={busy || !uTitle.trim()} onClick={() => void createUpdate()}>
                      <Plus className="h-3.5 w-3.5" /> Post update
                    </Button>
                  </div>
                </div>
              )}
              {updates.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">No status updates yet.</p>
              ) : (
                <ul className="space-y-2">
                  {updates.map((u) => (
                    <li
                      key={u.id}
                      className="rounded-xl border border-stone-100 dark:border-slate-800 px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{u.title}</p>
                          {u.body && (
                            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 whitespace-pre-wrap">
                              {u.body}
                            </p>
                          )}
                          <p className="text-[11px] text-slate-400 mt-1.5">
                            {u.author?.fullName || u.author?.email || 'Staff'} ·{' '}
                            {formatShortDate(u.createdAt)} ·{' '}
                            {u.isPublished ? (
                              <span className="text-emerald-600">Published</span>
                            ) : (
                              <span className="text-amber-600">Draft</span>
                            )}
                          </p>
                        </div>
                        {canWrite && (
                          <div className="flex gap-1 shrink-0">
                            <button
                              type="button"
                              className="text-[11px] px-2 py-1 rounded border border-stone-200 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-800"
                              onClick={() => void togglePublish(u.id, u.isPublished)}
                              disabled={busy}
                            >
                              {u.isPublished ? 'Unpublish' : 'Publish'}
                            </button>
                            <button
                              type="button"
                              className="p-1.5 rounded text-slate-400 hover:text-red-600"
                              onClick={() => void deleteUpdate(u.id)}
                              disabled={busy}
                              aria-label="Delete update"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === 'risks' && (
            <div className="space-y-4">
              {canWrite && (
                <div className="rounded-xl border border-stone-100 dark:border-slate-800 p-3 space-y-2">
                  <Input
                    placeholder="Risk title"
                    value={rTitle}
                    onChange={(e) => setRTitle(e.target.value)}
                  />
                  <textarea
                    className="w-full rounded-lg border border-stone-200 dark:border-slate-700 bg-transparent px-3 py-2 text-sm min-h-[56px]"
                    placeholder="Description (optional)"
                    value={rDesc}
                    onChange={(e) => setRDesc(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Select
                      value={rSeverity}
                      onChange={(e) => setRSeverity(e.target.value as ProjectRisk['severity'])}
                      className="w-auto text-xs"
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="critical">Critical</option>
                    </Select>
                    <Select
                      value={rOwnerId}
                      onChange={(e) => setROwnerId(e.target.value)}
                      className="w-auto text-xs"
                    >
                      <option value="">No owner</option>
                      {team
                        .filter((m) => m.isActive && m.role !== 'client')
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.fullName || m.email}
                          </option>
                        ))}
                    </Select>
                    <Button size="sm" disabled={busy || !rTitle.trim()} onClick={() => void createRisk()}>
                      <Plus className="h-3.5 w-3.5" /> Add risk
                    </Button>
                  </div>
                </div>
              )}
              {risks.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">No risks logged.</p>
              ) : (
                <ul className="space-y-2">
                  {risks.map((r) => (
                    <li
                      key={r.id}
                      className="rounded-xl border border-stone-100 dark:border-slate-800 px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium">
                            {r.title}{' '}
                            <span className={cn('text-[11px] font-semibold uppercase', severityColor[r.severity])}>
                              {r.severity}
                            </span>
                          </p>
                          {r.description && (
                            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{r.description}</p>
                          )}
                          <p className="text-[11px] text-slate-400 mt-1.5">
                            {r.status} · {r.owner?.fullName || r.owner?.email || 'Unowned'}
                          </p>
                        </div>
                        {canWrite && (
                          <div className="flex flex-wrap gap-1">
                            {r.status !== 'closed' && (
                              <>
                                {r.status !== 'mitigating' && (
                                  <button
                                    type="button"
                                    className="text-[11px] px-2 py-1 rounded border border-stone-200 dark:border-slate-700"
                                    onClick={() => void setRiskStatus(r.id, 'mitigating')}
                                    disabled={busy}
                                  >
                                    Mitigate
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="text-[11px] px-2 py-1 rounded border border-stone-200 dark:border-slate-700"
                                  onClick={() => void setRiskStatus(r.id, 'closed')}
                                  disabled={busy}
                                >
                                  <Check className="h-3 w-3 inline" /> Close
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              className="p-1.5 rounded text-slate-400 hover:text-red-600"
                              onClick={() => void deleteRisk(r.id)}
                              disabled={busy}
                              aria-label="Delete risk"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === 'decisions' && (
            <div className="space-y-4">
              {canWrite && (
                <div className="rounded-xl border border-stone-100 dark:border-slate-800 p-3 space-y-2">
                  <Input
                    placeholder="Decision title"
                    value={dTitle}
                    onChange={(e) => setDTitle(e.target.value)}
                  />
                  <textarea
                    className="w-full rounded-lg border border-stone-200 dark:border-slate-700 bg-transparent px-3 py-2 text-sm min-h-[56px]"
                    placeholder="Context / outcome"
                    value={dBody}
                    onChange={(e) => setDBody(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-2 items-center">
                    <Input
                      type="date"
                      value={dDate}
                      onChange={(e) => setDDate(e.target.value)}
                      className="w-auto text-xs"
                    />
                    <Button size="sm" disabled={busy || !dTitle.trim()} onClick={() => void createDecision()}>
                      <Plus className="h-3.5 w-3.5" /> Log decision
                    </Button>
                  </div>
                </div>
              )}
              {decisions.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">No decisions recorded.</p>
              ) : (
                <ul className="space-y-2">
                  {decisions.map((d) => (
                    <li
                      key={d.id}
                      className="rounded-xl border border-stone-100 dark:border-slate-800 px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium">{d.title}</p>
                          {d.body && (
                            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 whitespace-pre-wrap">
                              {d.body}
                            </p>
                          )}
                          <p className="text-[11px] text-slate-400 mt-1.5">
                            {formatShortDate(d.decidedOn)} ·{' '}
                            {d.decidedBy?.fullName || d.decidedBy?.email || 'Staff'}
                          </p>
                        </div>
                        {canWrite && (
                          <button
                            type="button"
                            className="p-1.5 rounded text-slate-400 hover:text-red-600"
                            onClick={() => void deleteDecision(d.id)}
                            disabled={busy}
                            aria-label="Delete decision"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
