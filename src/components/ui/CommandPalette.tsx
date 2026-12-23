import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  CheckSquare,
  FolderKanban,
  LayoutDashboard,
  Moon,
  Plus,
  Search,
  Sun,
  Users,
  Wallet,
  MessageSquare,
} from 'lucide-react';
import { cn, PRIORITY_META } from '../../lib/utils';
import type { Profile, Project, TaskItem } from '../../types/domain';
import { Avatar } from './Primitives';

interface PaletteItem {
  id: string;
  group: 'Actions' | 'Projects' | 'Tasks' | 'Team';
  title: string;
  subtitle?: string;
  avatarUrl?: string | null;
  icon?: typeof Search;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
  projects,
  myTasks,
  team,
  canManageProjects,
  darkMode,
  onToggleTheme,
  onNavigate,
  onOpenProject,
  onOpenTask,
  onCreateProject,
}: {
  open: boolean;
  onClose: () => void;
  projects: Project[];
  myTasks: TaskItem[];
  team: Profile[];
  canManageProjects: boolean;
  darkMode: boolean;
  onToggleTheme: () => void;
  onNavigate: (section: 'overview' | 'projects' | 'my_tasks' | 'messages' | 'team' | 'finance') => void;
  onOpenProject: (projectId: number) => void;
  onOpenTask: (projectId: number, taskId: number) => void;
  onCreateProject: () => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const actions: PaletteItem[] = [
      {
        id: 'nav-overview',
        group: 'Actions',
        title: 'Go to Company Overview',
        subtitle: 'KPIs, pipeline health & executive brief',
        icon: LayoutDashboard,
        onSelect: () => onNavigate('overview'),
      },
      {
        id: 'nav-projects',
        group: 'Actions',
        title: 'Browse All Projects',
        subtitle: `${projects.filter((p) => !p.isArchived).length} active projects`,
        icon: FolderKanban,
        onSelect: () => onNavigate('projects'),
      },
      {
        id: 'nav-mytasks',
        group: 'Actions',
        title: 'Open My Tasks',
        subtitle: 'Personal queue across all projects',
        icon: CheckSquare,
        onSelect: () => onNavigate('my_tasks'),
      },
      {
        id: 'nav-messages',
        group: 'Actions',
        title: 'Messages',
        subtitle: 'Direct messages with teammates',
        icon: MessageSquare,
        onSelect: () => onNavigate('messages'),
      },
      {
        id: 'nav-team',
        group: 'Actions',
        title: 'Team & Access Control',
        subtitle: 'Directory, roles & invitations',
        icon: Users,
        onSelect: () => onNavigate('team'),
      },
      {
        id: 'nav-finance',
        group: 'Actions',
        title: 'Finance',
        subtitle: 'Budgets, expenses & approvals',
        icon: Wallet,
        onSelect: () => onNavigate('finance'),
      },
      {
        id: 'toggle-theme',
        group: 'Actions',
        title: darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        subtitle: 'Update workspace appearance',
        icon: darkMode ? Sun : Moon,
        onSelect: onToggleTheme,
      },
    ];

    if (canManageProjects) {
      actions.unshift({
        id: 'create-project',
        group: 'Actions',
        title: 'Create New Project',
        subtitle: 'Start a new company initiative',
        icon: Plus,
        onSelect: onCreateProject,
      });
    }

    const projectItems: PaletteItem[] = projects
      .filter((p) => !p.isArchived)
      .map((p) => ({
        id: `proj-${p.id}`,
        group: 'Projects',
        title: p.title,
        subtitle: `${p.department} · ${p.taskStats?.done ?? 0}/${p.taskStats?.total ?? 0} tasks done`,
        icon: FolderKanban,
        onSelect: () => onOpenProject(p.id),
      }));

    const taskItems: PaletteItem[] = myTasks.map((t) => ({
      id: `task-${t.id}`,
      group: 'Tasks',
      title: t.title,
      subtitle: `${t.projectTitle ?? 'Project'} · ${PRIORITY_META[t.priority].label}`,
      icon: CheckSquare,
      onSelect: () => onOpenTask(t.projectId, t.id),
    }));

    const teamItems: PaletteItem[] = team
      .filter((m) => m.isActive)
      .map((m) => ({
        id: `member-${m.id}`,
        group: 'Team',
        title: m.fullName || m.email,
        subtitle: `${m.department} · ${m.role}`,
        avatarUrl: m.avatarUrl,
        onSelect: () => onNavigate('team'),
      }));

    return [...actions, ...projectItems, ...taskItems, ...teamItems];
  }, [
    projects,
    myTasks,
    team,
    canManageProjects,
    darkMode,
    onToggleTheme,
    onNavigate,
    onOpenProject,
    onOpenTask,
    onCreateProject,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 12);
    return allItems
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          (item.subtitle ?? '').toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q),
      )
      .slice(0, 14);
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) =>
          filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0,
        );
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filtered, activeIndex, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/55 pt-[10vh] px-3 sm:px-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label="Quick command search"
            className="w-full max-w-xl rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 py-3 border-b border-stone-200/80 dark:border-slate-800">
              <Search className="h-4 w-4 text-[#C59436] shrink-0" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to project, task, teammate, or command..."
                className="w-full bg-transparent text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
              />
              <kbd className="hidden sm:inline-flex items-center rounded border border-stone-200 dark:border-slate-700 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                ESC
              </kbd>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-2 space-y-0.5">
              {filtered.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No matching projects, tasks, or commands.
                </div>
              ) : (
                filtered.map((item, idx) => {
                  const Icon = item.icon;
                  const active = idx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        item.onSelect();
                        onClose();
                      }}
                      className={cn(
                        'w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer',
                        active
                          ? 'bg-stone-100/90 dark:bg-slate-800/90'
                          : 'hover:bg-stone-50 dark:hover:bg-slate-800/40',
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {item.group === 'Team' ? (
                          <Avatar name={item.title} avatarUrl={item.avatarUrl} size="sm" />
                        ) : Icon ? (
                          <div
                            className={cn(
                              'h-7 w-7 rounded-lg flex items-center justify-center shrink-0',
                              active
                                ? 'bg-[#C59436]/15 text-[#9E721F] dark:text-[#E0B153]'
                                : 'bg-stone-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
                            )}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </div>
                        ) : null}

                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {item.title}
                          </div>
                          {item.subtitle && (
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                          {item.group}
                        </span>
                        {active && <ArrowRight className="h-3.5 w-3.5 text-[#C59436]" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
