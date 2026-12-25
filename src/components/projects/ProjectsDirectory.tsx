import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Archive, ArchiveRestore, FolderKanban, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { formatShortDate, PROJECT_STATUS_META, cn } from '../../lib/utils';
import type { Profile, Project } from '../../types/domain';
import { Avatar, Button, Input } from '../ui/Primitives';
import { CompletionRing } from '../ui/DataViz';

type FilterTab = 'active' | 'on_hold' | 'completed' | 'archived' | 'all';

export function ProjectsDirectory({
  projects,
  profile,
  onOpenProject,
  onCreateProject,
  onEditProject,
  onRefresh,
  onProjectsChanged,
}: {
  projects: Project[];
  profile: Profile;
  onOpenProject: (projectId: number) => void;
  onCreateProject: () => void;
  onEditProject: (project: Project) => void;
  /** Preferred callback after archive/delete/mutate. */
  onRefresh?: () => void;
  /** Legacy alias — some call sites still pass this name. */
  onProjectsChanged?: () => void;
}) {
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canManage = profile.role === 'admin' || profile.role === 'manager';

  const notifyChanged = () => {
    if (typeof onRefresh === 'function') {
      onRefresh();
      return;
    }
    if (typeof onProjectsChanged === 'function') {
      onProjectsChanged();
    }
  };

  const filtered = useMemo(() => {
    return projects.filter((proj) => {
      if (filterTab === 'archived') {
        if (!proj.isArchived) return false;
      } else if (filterTab !== 'all') {
        if (proj.isArchived || proj.status !== filterTab) return false;
      } else {
        if (proj.isArchived) return false;
      }

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          proj.title.toLowerCase().includes(q) ||
          proj.department.toLowerCase().includes(q) ||
          (proj.description ?? '').toLowerCase().includes(q) ||
          (proj.primaryClient?.name ?? '').toLowerCase().includes(q) ||
          (proj.primaryClient?.company ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [projects, filterTab, search]);

  const toggleArchive = async (project: Project) => {
    setBusyId(project.id);
    setError(null);
    try {
      await apiFetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isArchived: !project.isArchived }),
      });
      notifyChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update archive state');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (project: Project) => {
    const confirmed =
      typeof window === 'undefined'
        ? true
        : window.confirm(
            `Delete project "${project.title}"? This cannot be undone from the app.`,
          );
    if (!confirmed) return;

    setBusyId(project.id);
    setError(null);
    try {
      await apiFetch(`/api/projects/${project.id}`, { method: 'DELETE' });
      notifyChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete project');
    } finally {
      setBusyId(null);
    }
  };

  const tabs: Array<{ id: FilterTab; label: string }> = [
    { id: 'all', label: 'All Active' },
    { id: 'active', label: 'Active' },
    { id: 'on_hold', label: 'On Hold' },
    { id: 'completed', label: 'Completed' },
    { id: 'archived', label: 'Archived' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-slate-900 border border-stone-200/80 dark:border-slate-800 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={cn(
                'px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                filterTab === tab.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects..."
              className="pl-9"
            />
          </div>
          {canManage && (
            <Button onClick={onCreateProject}>
              <Plus className="h-4 w-4" />
              New Project
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-12 text-center">
          <FolderKanban className="mx-auto h-9 w-9 text-slate-400" />
          <h3 className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            No matching projects
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {filterTab === 'archived'
              ? 'Archived projects will appear here.'
              : canManage
                ? 'Create a project to organize tasks, milestones, and team assignments.'
                : 'Ask a manager or administrator to assign you to a project.'}
          </p>
          {canManage && filterTab !== 'archived' && (
            <div className="mt-4">
              <Button size="sm" onClick={onCreateProject}>
                <Plus className="h-3.5 w-3.5" />
                Create First Project
              </Button>
            </div>
          )}
        </div>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5"
        >
          {filtered.map((proj) => {
            const statusMeta = PROJECT_STATUS_META[proj.status];
            const total = proj.taskStats?.total ?? 0;
            const done = proj.taskStats?.done ?? 0;
            const overdue = proj.taskStats?.overdue ?? 0;
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;

            return (
              <div
                key={proj.id}
                className="sm3-card rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-5 flex flex-col justify-between gap-4 hover:border-stone-300 dark:hover:border-slate-700 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <CompletionRing percentage={pct} size={44} strokeWidth={4} />
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenProject(proj.id)}
                          className="text-left group cursor-pointer"
                        >
                          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 group-hover:text-[#9E721F] dark:group-hover:text-[#E0B153] transition-colors truncate">
                            {proj.title}
                          </h3>
                        </button>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          <span>{proj.department}</span>
                          <span aria-hidden="true"> · </span>
                          <span className={statusMeta.textClass}>{statusMeta.label}</span>
                          {proj.primaryClient && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="text-slate-600 dark:text-slate-300">
                                {proj.primaryClient.name}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onEditProject(proj)}
                          aria-label={`Edit ${proj.title}`}
                          className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-stone-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === proj.id}
                          onClick={() => void toggleArchive(proj)}
                          title={proj.isArchived ? 'Restore project' : 'Archive project'}
                          aria-label={
                            proj.isArchived ? `Restore ${proj.title}` : `Archive ${proj.title}`
                          }
                          className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-stone-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                        >
                          {proj.isArchived ? (
                            <ArchiveRestore className="h-3.5 w-3.5" />
                          ) : (
                            <Archive className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {profile.role === 'admin' && (
                          <button
                            type="button"
                            disabled={busyId === proj.id}
                            onClick={() => void handleDelete(proj)}
                            aria-label={`Delete ${proj.title}`}
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:text-red-400 dark:hover:bg-red-950/40 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {proj.description && (
                    <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {proj.description}
                    </p>
                  )}
                </div>

                <div className="space-y-3 pt-3 border-t border-stone-100 dark:border-slate-800/80">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    <span>
                      {done}/{total} tasks
                      {overdue > 0 ? (
                        <span className="text-red-600 dark:text-red-400"> · {overdue} overdue</span>
                      ) : null}
                    </span>
                    {proj.endDate && <span>Due {formatShortDate(proj.endDate)}</span>}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex -space-x-1.5">
                      {(proj.members ?? []).slice(0, 5).map((m) => (
                        <Avatar
                          key={m.id}
                          name={m.user?.fullName || m.user?.email || 'Member'}
                          avatarUrl={m.user?.avatarUrl}
                          size="xs"
                        />
                      ))}
                      {(proj.members?.length ?? 0) > 5 && (
                        <span className="h-5 px-1.5 rounded-full bg-stone-100 dark:bg-slate-800 text-[10px] font-mono text-slate-600 dark:text-slate-300 flex items-center">
                          +{(proj.members?.length ?? 0) - 5}
                        </span>
                      )}
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => onOpenProject(proj.id)}>
                      Open Board
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </motion.div>
      )}
    </div>
  );
}
