import {
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Moon,
  Plus,
  Search,
  Sun,
  Users,
  Wallet,
  X,
  CheckSquare,
  MessageSquare,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import type { Profile, Project } from '../../types/domain';
import { Avatar } from '../ui/Primitives';
import { SM3Logo } from '../ui/SM3Logo';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

type NavSection = 'overview' | 'projects' | 'project_detail' | 'my_tasks' | 'messages' | 'team' | 'finance';

export function WorkspaceSidebar({
  section,
  setSection,
  setMobileMenuOpen,
  setCommandOpen,
  projects,
  activeProjectId,
  openProject,
  openCreateProject,
  canManageProjects,
  canAccessFinance,
  profile,
  darkMode,
  setDarkMode,
  signOut,
  dmUnreadCount = 0,
}: {
  section: NavSection;
  setSection: (s: NavSection) => void;
  setMobileMenuOpen: (v: boolean) => void;
  setCommandOpen: (v: boolean | ((p: boolean) => boolean)) => void;
  projects: Project[];
  activeProjectId: number | null;
  openProject: (id: number) => void;
  openCreateProject: () => void;
  canManageProjects: boolean;
  canAccessFinance: boolean;
  profile: Profile;
  darkMode: boolean;
  setDarkMode: (v: boolean | ((p: boolean) => boolean)) => void;
  signOut: () => void | Promise<void>;
  dmUnreadCount?: number;
}) {
  const navItems: Array<{
    id: Exclude<NavSection, 'project_detail'>;
    label: string;
    shortLabel: string;
    icon: typeof LayoutDashboard;
  }> = [
    { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects', shortLabel: 'Projects', icon: FolderKanban },
    { id: 'my_tasks', label: 'My Tasks', shortLabel: 'Tasks', icon: CheckSquare },
    { id: 'messages', label: 'Messages', shortLabel: 'DMs', icon: MessageSquare },
    { id: 'team', label: 'Team & Access', shortLabel: 'Team', icon: Users },
    ...(canAccessFinance
      ? ([{ id: 'finance' as const, label: 'Finance', shortLabel: 'Finance', icon: Wallet }] as const)
      : []),
  ];

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#0F141C] border-r border-stone-200/90 dark:border-slate-800/90">
      <div className="h-14 px-4 flex items-center justify-between border-b border-stone-200/80 dark:border-slate-800/90">
        <button type="button" onClick={() => { setSection('overview'); setMobileMenuOpen(false); }} className="cursor-pointer">
          <SM3Logo size="sm" />
        </button>
        <button type="button" onClick={() => setMobileMenuOpen(false)} className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close navigation">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="px-3 pt-3">
        <button type="button" onClick={() => { setCommandOpen(true); setMobileMenuOpen(false); }} className="w-full min-h-[38px] flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border border-stone-200/90 dark:border-slate-800 bg-stone-50/70 dark:bg-slate-900/80 text-xs text-slate-500 dark:text-slate-400 hover:border-stone-300 dark:hover:border-slate-700 transition-colors cursor-pointer">
          <span className="inline-flex items-center gap-2"><Search className="h-3.5 w-3.5 text-[#C59436]" /><span>Quick search...</span></span>
          <kbd className="font-mono text-[10px] text-slate-400">⌘K</kbd>
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <nav aria-label="Workspace navigation" className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id || (item.id === 'projects' && section === 'project_detail');
            const showBadge = item.id === 'messages' && dmUnreadCount > 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => { setSection(item.id); setMobileMenuOpen(false); }}
                className={cn(
                  'w-full min-h-[42px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer',
                  active
                    ? 'bg-stone-100/95 text-slate-900 dark:bg-slate-800/90 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-stone-50 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/50',
                )}
              >
                <Icon className={cn('h-4 w-4 shrink-0', active && 'text-[#B88424] dark:text-[#E0B153]')} />
                <span className="flex-1 text-left">{item.label}</span>
                {showBadge && (
                  <span className="h-5 min-w-[20px] px-1.5 rounded-full bg-red-600 text-[10px] font-semibold text-white flex items-center justify-center">
                    {dmUnreadCount > 9 ? '9+' : dmUnreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <div>
          <div className="px-3 mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">Active Projects</span>
            {canManageProjects && (
              <button type="button" onClick={openCreateProject} aria-label="Create project" className="p-1.5 rounded text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
                <Plus className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="space-y-0.5">
            {projects.filter((p) => !p.isArchived).slice(0, 8).map((proj) => (
              <button key={proj.id} type="button" onClick={() => openProject(proj.id)} className={cn('w-full min-h-[38px] text-left px-3 py-1.5 rounded-xl text-xs transition-colors truncate cursor-pointer flex items-center gap-2', section === 'project_detail' && activeProjectId === proj.id ? 'bg-[#C59436]/12 text-[#8F6518] font-semibold dark:bg-[#C59436]/15 dark:text-[#E5B85B]' : 'text-slate-600 hover:bg-stone-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/40 dark:hover:text-slate-100')}>
                <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', section === 'project_detail' && activeProjectId === proj.id ? 'bg-[#C59436]' : 'bg-stone-300 dark:bg-slate-700')} />
                <span className="truncate">{proj.title}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="p-3 border-t border-stone-200/80 dark:border-slate-800/90 space-y-2.5">
        <PWAInstallButton />
        <div className="flex items-center justify-between gap-2 px-2 py-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar name={profile.fullName || profile.email} avatarUrl={profile.avatarUrl} size="sm" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{profile.fullName || profile.email}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize truncate">{profile.role} · {profile.department}</div>
            </div>
          </div>
          <button type="button" onClick={() => setDarkMode((d) => !d)} aria-label="Toggle color theme" className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-stone-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer">
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
        <button type="button" onClick={() => void signOut()} className="w-full min-h-[40px] flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs text-slate-600 hover:text-slate-900 hover:bg-stone-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 cursor-pointer">
          <LogOut className="h-3.5 w-3.5" /><span>Sign out</span>
        </button>
      </div>
    </div>
  );
}
