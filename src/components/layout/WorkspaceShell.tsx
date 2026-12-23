/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useRealtime } from '../../hooks/useRealtime';
import { apiFetch } from '../../lib/api';
import type { Profile, Project, RealtimeEvent, TaskItem } from '../../types/domain';
import { SignInScreen } from '../auth/SignInScreen';
import { SM3Logo } from '../ui/SM3Logo';
import { OfflineBanner } from '../pwa/OfflineBanner';
import { WorkspaceSidebar } from './WorkspaceSidebar';
import { WorkspaceFrame } from './WorkspaceFrame';
import { ClientPortal } from '../client/ClientPortal';

type NavSection = 'overview' | 'projects' | 'project_detail' | 'my_tasks' | 'messages' | 'team' | 'finance';

function getInitialTheme(): boolean {
  if (typeof window === 'undefined') return false;
  const saved = window.localStorage.getItem('sm3-flow-theme');
  if (saved === 'dark') return true;
  if (saved === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function WorkspaceShell() {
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
  const [dmUnreadCount, setDmUnreadCount] = useState(0);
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
      setTeam(teamRes.members ?? []);
      setMyTasks(tasksRes.tasks ?? []);
    } catch {
      // Handled by individual views
    }
  }, [profile]);

  useEffect(() => {
    void loadWorkspaceLists();
  }, [loadWorkspaceLists, refreshSignal]);

  useEffect(() => {
    if (!profile || profile.role === 'client') return;
    let active = true;
    const load = async () => {
      try {
        const res = await apiFetch<{ unreadTotal: number }>('/api/dm/unread-count');
        if (active) setDmUnreadCount(res.unreadTotal ?? 0);
      } catch {
        // silent
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 20000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [profile, refreshSignal]);

  const handleRealtimeEvent = useCallback((event: RealtimeEvent) => {
    setRefreshSignal((s) => s + 1);
    if (event.type === 'task:created' || event.type === 'task:updated') {
      setIncomingTaskEvent({
        type: event.type === 'task:created' ? 'created' : 'updated',
        task: event.task,
        seq: Date.now(),
      });
      if (selectedTaskId && event.task?.id === selectedTaskId) {
        setTaskDrawerTick((t) => t + 1);
      }
    } else if (event.type === 'task:deleted') {
      setIncomingTaskEvent({ type: 'deleted', taskId: event.taskId, seq: Date.now() });
      if (selectedTaskId === event.taskId) setSelectedTaskId(null);
    } else if (
      selectedTaskId &&
      (event.type === 'subtask:changed' ||
        event.type === 'comment:created' ||
        event.type === 'comment:deleted' ||
        event.type === 'attachment:changed') &&
      event.taskId === selectedTaskId
    ) {
      setTaskDrawerTick((t) => t + 1);
    }
  }, [selectedTaskId]);

  useRealtime({
    enabled: Boolean(profile),
    mode: realtimeMode,
    onEvent: handleRealtimeEvent,
  });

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

  if (profile.role === 'client') {
    return <ClientPortal />;
  }

  const canManageProjects = profile.role === 'admin' || profile.role === 'manager';
  const canAccessFinance =
    profile.role !== 'client' &&
    (canManageProjects || (profile.department || '').trim().toLowerCase() === 'finance');
  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const openProject = (projectId: number) => {
    setActiveProjectId(projectId);
    setSection('project_detail');
    setMobileMenuOpen(false);
  };

  const openCreateProject = () => {
    setEditingProject(null);
    setProjectFormOpen(true);
  };

  const openEditProject = (project: Project) => {
    setEditingProject(project);
    setProjectFormOpen(true);
  };

  const breadcrumbLabel = (() => {
    if (section === 'overview') return 'Overview';
    if (section === 'projects') return 'Projects';
    if (section === 'my_tasks') return 'My Tasks';
    if (section === 'messages') return 'Messages';
    if (section === 'team') return 'Team & Access';
    if (section === 'finance') return 'Finance';
    return activeProject ? activeProject.title : 'Project Workspace';
  })();

  return (
    <WorkspaceFrame
      section={section}
      setSection={setSection}
      activeProjectId={activeProjectId}
      setActiveProjectId={setActiveProjectId}
      selectedTaskId={selectedTaskId}
      setSelectedTaskId={setSelectedTaskId}
      projects={projects}
      myTasks={myTasks}
      team={team}
      profile={profile}
      projectFormOpen={projectFormOpen}
      setProjectFormOpen={setProjectFormOpen}
      editingProject={editingProject}
      setEditingProject={setEditingProject}
      mobileMenuOpen={mobileMenuOpen}
      setMobileMenuOpen={setMobileMenuOpen}
      commandOpen={commandOpen}
      setCommandOpen={setCommandOpen}
      darkMode={darkMode}
      setDarkMode={setDarkMode}
      refreshSignal={refreshSignal}
      setRefreshSignal={setRefreshSignal}
      taskDrawerTick={taskDrawerTick}
      incomingTaskEvent={incomingTaskEvent}
      setIncomingTaskEvent={setIncomingTaskEvent}
      canManageProjects={canManageProjects}
      canAccessFinance={canAccessFinance}
      breadcrumbLabel={breadcrumbLabel}
      openProject={openProject}
      openCreateProject={openCreateProject}
      openEditProject={openEditProject}
      signOut={signOut}
      onDmUnreadChange={setDmUnreadCount}
      dmUnreadCount={dmUnreadCount}
      sidebarContent={
        <WorkspaceSidebar
          section={section}
          setSection={setSection}
          setMobileMenuOpen={setMobileMenuOpen}
          setCommandOpen={setCommandOpen}
          projects={projects}
          activeProjectId={activeProjectId}
          openProject={openProject}
          openCreateProject={openCreateProject}
          canManageProjects={canManageProjects}
          canAccessFinance={canAccessFinance}
          profile={profile}
          darkMode={darkMode}
          setDarkMode={setDarkMode}
          signOut={signOut}
          dmUnreadCount={dmUnreadCount}
        />
      }
    />
  );
}
