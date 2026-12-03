/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import {
  CheckSquare,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { useRealtime } from './hooks/useRealtime';
import { apiFetch } from './lib/api';
import { cn } from './lib/utils';
import type { Profile, Project, RealtimeEvent, TaskItem } from './types/domain';
import { SignInScreen } from './components/auth/SignInScreen';
import { Avatar, Button } from './components/ui/Primitives';
import { SM3Logo } from './components/ui/SM3Logo';
import { CommandPalette } from './components/ui/CommandPalette';
import { CompanyDashboard } from './components/dashboard/CompanyDashboard';
import { ProjectsDirectory } from './components/projects/ProjectsDirectory';
import { ProjectWorkspace } from './components/projects/ProjectWorkspace';
import { ProjectFormModal } from './components/projects/ProjectFormModal';
import { TaskDetailDrawer } from './components/tasks/TaskDetailDrawer';
import { MyTasksView } from './components/tasks/MyTasksView';
import { TeamManagementView } from './components/team/TeamManagementView';
import { PWAInstallButton } from './components/pwa/PWAInstallButton';
import { OfflineBanner } from './components/pwa/OfflineBanner';
import { NotificationBell } from './components/ui/NotificationBell';

type NavSection = 'overview' | 'projects' | 'project_detail' | 'my_tasks' | 'team';

function getInitialTheme(): boolean {
  if (typeof window === 'undefined') return false;
  const saved = window.localStorage.getItem('sm3-flow-theme');
  if (saved === 'dark') return true;
  if (saved === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function WorkspaceShell() {
  const { profile, realtimeMode, loading, signOut } = useAuth();

  const [section, setSection] = useState<NavSection>('overview');
  const [activeProjectId, setActiveProjectId] = useState<number | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);

  const [projects, setProjects] = useState<Project[]>([]);
  const [myTasks, setMyTasks] = useState<TaskItem[]>([]);
  const [team, setTeam] = useState<Profile[]>([]);
  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(getInitialTheme);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [taskDrawerTick, setTaskDrawerTick] = useState(0);
  const [incomingTaskEvent, setIncomingTaskEvent] = useState<{
    type: 'created' | 'updated' | 'deleted' | 'project_updated';
    task?: TaskItem;
    taskId?: number;
    seq: number;
  } | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    window.localStorage.setItem('sm3-flow-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const loadWorkspaceLists = useCallback(async () => {
    if (!profile) return;
    try {
      const [projRes, teamRes, tasksRes] = await Promise.all([
        apiFetch<{ projects: Project[] }>('/api/projects'),
        apiFetch<{ members: Profile[] }>('/api/team'),
        apiFetch<{ tasks: TaskItem[] }>('/api/my-tasks'),
      ]);
      setProjects(projRes.projects);
      setTeam(teamRes.members);
      setMyTasks(tasksRes.tasks);
    } catch {
      // Handled by individual views
    }
  }, [profile]);

  useEffect(() => {
    void loadWorkspaceLists();
  }, [loadWorkspaceLists, refreshSignal]);

  const handleRealtimeEvent = useCallback(
    (event: RealtimeEvent) => {
      setRefreshSignal((s) => s + 1);

      const eventTaskId =
        'taskId' in event ? event.taskId : 'task' in event ? event.task.id : null;
      if (selectedTaskId && eventTaskId === selectedTaskId) {
        setTaskDrawerTick((t) => t + 1);
      }

      if (section === 'project_detail' && activeProjectId === event.projectId) {
        if (event.type === 'task:created') {
          setIncomingTaskEvent((prev) => ({
            type: 'created',
            task: event.task,
            seq: (prev?.seq ?? 0) + 1,
          }));
        } else if (event.type === 'task:updated') {
          setIncomingTaskEvent((prev) => ({
            type: 'updated',
            task: event.task,
            seq: (prev?.seq ?? 0) + 1,
          }));
        } else if (event.type === 'task:deleted') {
          setIncomingTaskEvent((prev) => ({
            type: 'deleted',
            taskId: event.taskId,
            seq: (prev?.seq ?? 0) + 1,
          }));
        } else if (event.type === 'project:updated') {
          setIncomingTaskEvent((prev) => ({
            type: 'project_updated',
            seq: (prev?.seq ?? 0) + 1,
          }));
        }
      }
    },
    [section, activeProjectId, selectedTaskId],
  );

  const handlePollRefresh = useCallback(() => {
    setRefreshSignal((s) => s + 1);
    if (selectedTaskId) {
      setTaskDrawerTick((t) => t + 1);
    }
    if (section === 'project_detail' && activeProjectId) {
      setIncomingTaskEvent((prev) => ({
        type: 'project_updated',
        seq: (prev?.seq ?? 0) + 1,
      }));
    }
  }, [section, activeProjectId, selectedTaskId]);

  useRealtime(Boolean(profile), realtimeMode, handleRealtimeEvent, handlePollRefresh);

  if (loading) {
    return (
      <div className="min-h-screen sm3-canvas flex flex-col items-center justify-center gap-4">
        <SM3Logo size="lg" />
        <div className="text-sm text-slate-500 dark:text-slate-400">Loading SM3 Flow...</div>
      </div>
    );
  }

  if (!profile) {
    return (
      <>
        <SignInScreen darkMode={darkMode} onToggleTheme={() => setDarkMode((d) => !d)} />
        <OfflineBanner />
      </>
    );
  }

  const canManageProjects = profile.role === 'admin' || profile.role === 'manager';
  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const openProject = (projectId: number) => {
    setActiveProjectId(projectId);
    setSection('project_detail');
    setMobileMenuOpen(false);
  };

  const openCreateProject = () => {
    setEditingProject(null);
    setProjectFormOpen(true);
    setMobileMenuOpen(false);
  };

  const openEditProject = (project: Project) => {
    setEditingProject(project);
    setProjectFormOpen(true);
  };

  const breadcrumbLabel = (() => {
    if (section === 'overview') return 'Overview';
    if (section === 'projects') return 'Projects';
    if (section === 'my_tasks') return 'My Tasks';
    if (section === 'team') return 'Team & Access';
    return activeProject ? activeProject.title : 'Project Workspace';
  })();

  const navItems: Array<{
    id: Exclude<NavSection, 'project_detail'>;
    label: string;
    shortLabel: string;
    icon: typeof LayoutDashboard;
  }> = [
    { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects', shortLabel: 'Projects', icon: FolderKanban },
    { id: 'my_tasks', label: 'My Tasks', shortLabel: 'Tasks', icon: CheckSquare },
    { id: 'team', label: 'Team & Access', shortLabel: 'Team', icon: Users },
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0F141C] border-r border-stone-200/90 dark:border-slate-800/90">
      <div className="h-14 px-4 flex items-center justify-between border-b border-stone-200/80 dark:border-slate-800/90">
        <button
          type="button"
          onClick={() => {
            setSection('overview');
            setMobileMenuOpen(false);
          }}
          className="cursor-pointer"
        >
          <SM3Logo size="sm" />
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="px-3 pt-3">
        <button
          type="button"
          onClick={() => {
            setCommandOpen(true);
            setMobileMenuOpen(false);
          }}
          className="w-full min-h-[38px] flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border border-stone-200/90 dark:border-slate-800 bg-stone-50/70 dark:bg-slate-900/80 text-xs text-slate-500 dark:text-slate-400 hover:border-stone-300 dark:hover:border-slate-700 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Search className="h-3.5 w-3.5 text-[#C59436]" />
            <span>Quick search...</span>
          </span>
          <kbd className="font-mono text-[10px] text-slate-400">⌘K</kbd>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <nav aria-label="Workspace navigation" className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              section === item.id ||
              (item.id === 'projects' && section === 'project_detail');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setMobileMenuOpen(false);
                }}
                className={cn(
                  'w-full min-h-[42px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer',
                  active
                    ? 'bg-stone-100/95 text-slate-900 dark:bg-slate-800/90 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-stone-50 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800/50',
                )}
              >
                <Icon
                  className={cn(
                    'h-4 w-4 shrink-0',
                    active && 'text-[#B88424] dark:text-[#E0B153]',
                  )}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div>
          <div className="px-3 mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Active Projects
            </span>
            {canManageProjects && (
              <button
                type="button"
                onClick={openCreateProject}
                aria-label="Create project"
                className="p-1.5 rounded text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="space-y-0.5">
            {projects
              .filter((p) => !p.isArchived)
              .slice(0, 8)
              .map((proj) => (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => openProject(proj.id)}
                  className={cn(
                    'w-full min-h-[38px] text-left px-3 py-1.5 rounded-xl text-xs transition-colors truncate cursor-pointer flex items-center gap-2',
                    section === 'project_detail' && activeProjectId === proj.id
                      ? 'bg-[#C59436]/12 text-[#8F6518] font-semibold dark:bg-[#C59436]/15 dark:text-[#E5B85B]'
                      : 'text-slate-600 hover:bg-stone-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/40 dark:hover:text-slate-100',
                  )}
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full shrink-0',
                      section === 'project_detail' && activeProjectId === proj.id
                        ? 'bg-[#C59436]'
                        : 'bg-stone-300 dark:bg-slate-700',
                    )}
                  />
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
            <Avatar
              name={profile.fullName || profile.email}
              avatarUrl={profile.avatarUrl}
              size="sm"
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {profile.fullName || profile.email}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize truncate">
                {profile.role} · {profile.department}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            aria-label="Toggle color theme"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-stone-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        <button
          type="button"
          onClick={() => void signOut()}
          className="w-full min-h-[40px] flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs text-slate-600 hover:text-slate-900 hover:bg-stone-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen sm3-canvas flex">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-950/55 flex"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="w-72 max-w-[82vw] h-full">{sidebarContent}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-[52px] sm:h-14 px-3 sm:px-6 bg-white/90 dark:bg-[#0F141C]/90 backdrop-blur-md border-b border-stone-200/80 dark:border-slate-800/90 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden shrink-0">
              <SM3Logo size="sm" showFlowWordmark={false} />
            </div>
            <span className="font-display text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">
              {breadcrumbLabel}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <NotificationBell
              onOpenTask={(projId, taskId) => {
                setActiveProjectId(projId);
                setSection('project_detail');
                setSelectedTaskId(taskId);
              }}
            />
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label="Quick command search"
              className="min-h-[40px] sm:min-h-[34px] px-2.5 inline-flex items-center gap-2 rounded-lg border border-stone-200/90 dark:border-slate-800 bg-stone-50/70 dark:bg-slate-900/80 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5 text-[#C59436]" />
              <span className="hidden md:inline">Search</span>
              <kbd className="hidden md:inline font-mono text-[10px] text-slate-400">⌘K</kbd>
            </button>
            <div className="lg:hidden">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle color theme"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {canManageProjects && section !== 'project_detail' && (
              <Button size="sm" onClick={openCreateProject}>
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">New Project</span>
                <span className="sm:hidden">New</span>
              </Button>
            )}
          </div>
        </header>

        <main className="flex-1 px-3.5 py-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {section === 'overview' && (
            <CompanyDashboard
              profile={profile}
              onOpenProject={openProject}
              onOpenTask={(projId, taskId) => {
                setActiveProjectId(projId);
                setSection('project_detail');
                setSelectedTaskId(taskId);
              }}
              onOpenMyTasks={() => setSection('my_tasks')}
              onOpenProjects={() => setSection('projects')}
              onCreateProject={openCreateProject}
              refreshSignal={refreshSignal}
            />
          )}

          {section === 'projects' && (
            <ProjectsDirectory
              projects={projects}
              profile={profile}
              onOpenProject={openProject}
              onCreateProject={openCreateProject}
              onEditProject={openEditProject}
              onRefresh={() => setRefreshSignal((s) => s + 1)}
            />
          )}

          {section === 'project_detail' && activeProjectId !== null && (
            <ProjectWorkspace
              projectId={activeProjectId}
              currentUser={profile}
              team={team}
              onSelectTask={(taskId) => setSelectedTaskId(taskId)}
              onEditProject={openEditProject}
              incomingTaskEvent={incomingTaskEvent}
              onProjectUpdated={() => setRefreshSignal((s) => s + 1)}
            />
          )}

          {section === 'my_tasks' && (
            <MyTasksView
              profile={profile}
              team={team}
              onSelectTask={(taskId) => setSelectedTaskId(taskId)}
              refreshSignal={refreshSignal}
            />
          )}

          {section === 'team' && (
            <TeamManagementView
              currentUser={profile}
              team={team}
              onTeamUpdated={() => setRefreshSignal((s) => s + 1)}
            />
          )}
        </main>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-[60px] bg-white/95 dark:bg-[#0F141C]/95 backdrop-blur-md border-t border-stone-200/80 dark:border-slate-800 grid grid-cols-4 items-center px-1"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            section === item.id || (item.id === 'projects' && section === 'project_detail');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={cn(
                'min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-lg transition-colors cursor-pointer',
                active
                  ? 'text-[#9E721F] dark:text-[#E0B153] font-semibold'
                  : 'text-slate-500 dark:text-slate-400',
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[11px] tracking-tight leading-none">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        projects={projects}
        myTasks={myTasks}
        team={team}
        canManageProjects={canManageProjects}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
        onNavigate={(next) => {
          setSection(next);
          setMobileMenuOpen(false);
        }}
        onOpenProject={openProject}
        onOpenTask={(projId, taskId) => {
          setActiveProjectId(projId);
          setSection('project_detail');
          setSelectedTaskId(taskId);
        }}
        onCreateProject={openCreateProject}
      />

      <ProjectFormModal
        open={projectFormOpen}
        onClose={() => setProjectFormOpen(false)}
        team={team}
        editingProject={editingProject}
        onSaved={(saved) => {
          setRefreshSignal((s) => s + 1);
          if (!editingProject) {
            openProject(saved.id);
          } else {
            setIncomingTaskEvent((prev) => ({
              type: 'project_updated',
              seq: (prev?.seq ?? 0) + 1,
            }));
          }
        }}
      />

      <TaskDetailDrawer
        taskId={selectedTaskId}
        currentUser={profile}
        team={team}
        onClose={() => setSelectedTaskId(null)}
        onTaskUpdated={(updated) => {
          setRefreshSignal((s) => s + 1);
          setIncomingTaskEvent((prev) => ({
            type: 'updated',
            task: updated,
            seq: (prev?.seq ?? 0) + 1,
          }));
        }}
        onTaskDeleted={(deletedId) => {
          setRefreshSignal((s) => s + 1);
          setIncomingTaskEvent((prev) => ({
            type: 'deleted',
            taskId: deletedId,
            seq: (prev?.seq ?? 0) + 1,
          }));
        }}
        realtimeTick={taskDrawerTick}
      />

      <OfflineBanner />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <WorkspaceShell />
    </AuthProvider>
  );
}
