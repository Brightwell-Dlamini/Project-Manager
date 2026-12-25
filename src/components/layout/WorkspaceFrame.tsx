import type React from 'react';
import { Menu, Moon, Plus, Search, Sun } from 'lucide-react';
import type { Profile, Project, TaskItem } from '../../types/domain';
import { Button } from '../ui/Primitives';
import { SM3Logo } from '../ui/SM3Logo';
import { CommandPalette } from '../ui/CommandPalette';
import { CompanyDashboard } from '../dashboard/CompanyDashboard';
import { ProjectsDirectory } from '../projects/ProjectsDirectory';
import { ProjectWorkspace } from '../projects/ProjectWorkspace';
import { ProjectFormModal } from '../projects/ProjectFormModal';
import { TaskDetailDrawer } from '../tasks/TaskDetailDrawer';
import { MyTasksView } from '../tasks/MyTasksView';
import { TeamManagementView } from '../team/TeamManagementView';
import { FinancePortal } from '../finance/FinancePortal';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import { OfflineBanner } from '../pwa/OfflineBanner';
import { NotificationBell } from '../ui/NotificationBell';
import { MessagesView } from '../messages/MessagesView';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { MobileBottomNav } from './MobileBottomNav';

type NavSection = 'overview' | 'projects' | 'project_detail' | 'my_tasks' | 'messages' | 'team' | 'finance';

export function WorkspaceFrame(props: {
  section: NavSection;
  setSection: (s: NavSection) => void;
  activeProjectId: number | null;
  setActiveProjectId: (id: number | null) => void;
  selectedTaskId: number | null;
  setSelectedTaskId: (id: number | null) => void;
  projects: Project[];
  myTasks: TaskItem[];
  team: Profile[];
  projectFormOpen: boolean;
  setProjectFormOpen: (v: boolean) => void;
  editingProject: Project | null;
  setEditingProject: (p: Project | null) => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (v: boolean) => void;
  commandOpen: boolean;
  setCommandOpen: (v: boolean | ((p: boolean) => boolean)) => void;
  darkMode: boolean;
  setDarkMode: (v: boolean | ((p: boolean) => boolean)) => void;
  refreshSignal: number;
  setRefreshSignal: (fn: (s: number) => number) => void;
  taskDrawerTick: number;
  incomingTaskEvent: {
    type: 'created' | 'updated' | 'deleted' | 'project_updated';
    task?: TaskItem;
    taskId?: number;
    seq: number;
  } | null;
  setIncomingTaskEvent?: (v: any) => void;
  profile: Profile;
  canManageProjects: boolean;
  canAccessFinance: boolean;
  breadcrumbLabel: string;
  openProject: (id: number) => void;
  openCreateProject: () => void;
  openEditProject?: (p: Project) => void;
  signOut: () => void | Promise<void>;
  sidebarContent: React.ReactNode;
  onDmUnreadChange?: (count: number) => void;
  dmUnreadCount?: number;
}) {
  const {
    section, setSection, activeProjectId, setActiveProjectId,
    selectedTaskId, setSelectedTaskId, projects, myTasks, team,
    projectFormOpen, setProjectFormOpen, editingProject, setEditingProject,
    mobileMenuOpen, setMobileMenuOpen, commandOpen, setCommandOpen,
    darkMode, setDarkMode, refreshSignal, setRefreshSignal, taskDrawerTick,
    profile, canManageProjects,
    canAccessFinance, breadcrumbLabel, openProject, openCreateProject,
    sidebarContent, incomingTaskEvent, onDmUnreadChange,
    dmUnreadCount = 0,
  } = props;

  const openEditProject = props.openEditProject ?? ((p: Project) => {
    setEditingProject(p);
    setProjectFormOpen(true);
  });

  const setIncomingTaskEvent = props.setIncomingTaskEvent ?? (() => {});

  const closeProjectForm = () => {
    setProjectFormOpen(false);
    setEditingProject(null);
  };

  const handleProjectSaved = (_project: Project) => {
    setProjectFormOpen(false);
    setEditingProject(null);
    setRefreshSignal((s) => s + 1);
  };

  return (
    <div className="min-h-screen sm3-canvas flex">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden bg-slate-950/55 flex" onMouseDown={(e) => { if (e.target === e.currentTarget) setMobileMenuOpen(false); }}>
          <div className="w-72 max-w-[82vw] h-full">{sidebarContent}</div>
        </div>
      )}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-[52px] sm:h-14 px-3 sm:px-6 bg-white/90 dark:bg-[#0F141C]/90 backdrop-blur-md border-b border-stone-200/80 dark:border-slate-800/90 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <button type="button" onClick={() => setMobileMenuOpen(true)} aria-label="Open navigation" className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer">
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden shrink-0"><SM3Logo size="sm" showFlowWordmark={false} /></div>
            <span className="font-display text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">{breadcrumbLabel}</span>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <NotificationBell
              onOpenTask={(projId, taskId) => { setActiveProjectId(projId); setSection('project_detail'); setSelectedTaskId(taskId); }}
              onOpenMessages={() => setSection('messages')}
              onOpenProject={(projId) => { setActiveProjectId(projId); setSection('project_detail'); setSelectedTaskId(null); }}
            />
            <button type="button" onClick={() => setCommandOpen(true)} aria-label="Quick command search" className="min-h-[40px] sm:min-h-[34px] px-2.5 inline-flex items-center gap-2 rounded-lg border border-stone-200/90 dark:border-slate-800 bg-stone-50/70 dark:bg-slate-900/80 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              <Search className="h-3.5 w-3.5 text-[#C59436]" /><span className="hidden md:inline">Search</span><kbd className="hidden md:inline font-mono text-[10px] text-slate-400">⌘K</kbd>
            </button>
            <div className="lg:hidden"><PWAInstallButton compact /></div>
            <button type="button" onClick={() => setDarkMode((d) => !d)} aria-label="Toggle color theme" className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer">
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {canManageProjects && section !== 'project_detail' && (
              <Button size="sm" onClick={openCreateProject}><Plus className="h-3.5 w-3.5" /><span className="hidden sm:inline">New Project</span><span className="sm:hidden">New</span></Button>
            )}
          </div>
        </header>
        <main className="flex-1 px-3.5 py-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {section === 'overview' && (
            <CompanyDashboard profile={profile} onOpenProject={openProject} onOpenTask={(projId, taskId) => { setActiveProjectId(projId); setSection('project_detail'); setSelectedTaskId(taskId); }} onOpenMyTasks={() => setSection('my_tasks')} onOpenProjects={() => setSection('projects')} onCreateProject={openCreateProject} refreshSignal={refreshSignal} />
          )}
          {section === 'projects' && (
            <ProjectsDirectory
              profile={profile}
              projects={projects}
              onOpenProject={openProject}
              onCreateProject={openCreateProject}
              onEditProject={openEditProject}
              onRefresh={() => setRefreshSignal((s) => s + 1)}
            />
          )}
          {section === 'project_detail' && activeProjectId && (
            <ErrorBoundary fallbackTitle="Project workspace failed to render">
            <ProjectWorkspace
              projectId={activeProjectId}
              currentUser={profile}
              team={team}
              onSelectTask={(taskId) => setSelectedTaskId(taskId)}
              onEditProject={openEditProject}
              incomingTaskEvent={incomingTaskEvent}
              onProjectUpdated={() => setRefreshSignal((s) => s + 1)}
            />
            </ErrorBoundary>
          )}
          {section === 'my_tasks' && (
            <ErrorBoundary fallbackTitle="My Tasks failed to render">
            <MyTasksView
              profile={profile}
              team={team}
              onSelectTask={(taskId, projectId) => {
                setActiveProjectId(projectId);
                setSection('project_detail');
                setSelectedTaskId(taskId);
              }}
              refreshSignal={refreshSignal}
            />
            </ErrorBoundary>
          )}
          {section === 'messages' && (
            <ErrorBoundary fallbackTitle="Messages failed to render">
              <MessagesView
                currentUser={profile}
                team={team}
                onUnreadChange={onDmUnreadChange}
              />
            </ErrorBoundary>
          )}
          {section === 'finance' && canAccessFinance && (
            <FinancePortal currentUser={profile} projects={projects} />
          )}
          {section === 'finance' && !canAccessFinance && (
            <div className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#11161F] p-8 text-center text-sm text-slate-600 dark:text-slate-300">
              Finance is limited to administrators, managers, and Finance department members.
            </div>
          )}
          {section === 'team' && (
            <TeamManagementView currentUser={profile} team={team} onTeamUpdated={() => setRefreshSignal((s) => s + 1)} />
          )}
        </main>
      </div>
      <ProjectFormModal
        open={projectFormOpen}
        editingProject={editingProject}
        team={team}
        onClose={closeProjectForm}
        onSaved={handleProjectSaved}
      />
      {selectedTaskId && (
        <ErrorBoundary fallbackTitle="Task details failed to render">
        <TaskDetailDrawer
          taskId={selectedTaskId}
          currentUser={profile}
          team={team}
          onClose={() => setSelectedTaskId(null)}
          onTaskUpdated={() => setRefreshSignal((s) => s + 1)}
          onTaskDeleted={(deletedId) => {
            setSelectedTaskId(null);
            setRefreshSignal((s) => s + 1);
            setIncomingTaskEvent({
              type: 'deleted',
              taskId: deletedId,
              seq: Date.now(),
            });
          }}
          realtimeTick={taskDrawerTick}
        />
        </ErrorBoundary>
      )}
      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        projects={projects}
        myTasks={myTasks}
        team={team}
        canManageProjects={canManageProjects}
        canAccessFinance={canAccessFinance}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
        onNavigate={(s) => setSection(s as NavSection)}
        onOpenProject={openProject}
        onOpenTask={(projId, taskId) => {
          setActiveProjectId(projId);
          setSection('project_detail');
          setSelectedTaskId(taskId);
        }}
        onCreateProject={openCreateProject}
      />
      <OfflineBanner />
      <MobileBottomNav
        section={section}
        setSection={setSection}
        canAccessFinance={canAccessFinance}
        dmUnreadCount={dmUnreadCount}
      />
    </div>
  );
}
