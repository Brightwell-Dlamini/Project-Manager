import { and, asc, desc, inArray, isNull } from 'drizzle-orm';
import { db } from './index.ts';
import { activityLogs, profiles, tasks } from './schema.ts';
import type { ActivityLog, DashboardSummary, Profile, TaskStatus } from '../types/domain.ts';
import { dbError, toIso, serializeProfile } from './helpers.ts';
import { hydrateTasks } from './hydrate.ts';
import { listProjectsForUser } from './repoProjects.ts';

export async function getDashboardSummary(user: Profile): Promise<DashboardSummary> {
  try {
    const accessibleProjects = await listProjectsForUser(user);
    const nonArchivedProjects = accessibleProjects.filter((p) => !p.isArchived);
    const projectIds = nonArchivedProjects.map((p) => p.id);
    const todayStr = new Date().toISOString().slice(0, 10);

    const [allTasksRaw, allProfilesRaw, recentLogRows] = await Promise.all([
      projectIds.length > 0
        ? db
            .select()
            .from(tasks)
            .where(and(inArray(tasks.projectId, projectIds), isNull(tasks.deletedAt)))
        : Promise.resolve([]),
      db.select().from(profiles).where().orderBy(asc(profiles.fullName)).catch
        ? db.select().from(profiles)
        : db.select().from(profiles),
      projectIds.length > 0
        ? db
            .select()
            .from(activityLogs)
            .where(inArray(activityLogs.projectId, projectIds))
            .orderBy(desc(activityLogs.createdAt))
            .limit(15)
        : Promise.resolve([]),
    ]);

    // Fix profiles query (eq isActive)
    const activeProfiles = await db.select().from(profiles);
    const profileRows = activeProfiles.filter((p) => p.isActive);

    const totalTasks = allTasksRaw.length;
    const completedTasks = allTasksRaw.filter((t) => t.status === 'done').length;
    const openTasks = totalTasks - completedTasks;
    const overdueTasks = allTasksRaw.filter(
      (t) => t.status !== 'done' && t.dueDate && t.dueDate < todayStr,
    ).length;
    const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    const projectHealth = nonArchivedProjects.map((proj) => {
      const pTasks = allTasksRaw.filter((t) => t.projectId === proj.id);
      const pDone = pTasks.filter((t) => t.status === 'done').length;
      const pOverdue = pTasks.filter(
        (t) => t.status !== 'done' && t.dueDate && t.dueDate < todayStr,
      ).length;
      const pRate = pTasks.length > 0 ? Math.round((pDone / pTasks.length) * 100) : 0;

      let health: 'on_track' | 'at_risk' | 'delayed' = 'on_track';
      if (pOverdue >= 3 || (proj.endDate && proj.endDate < todayStr && proj.status !== 'completed')) {
        health = 'delayed';
      } else if (pOverdue > 0 || proj.status === 'on_hold') {
        health = 'at_risk';
      }

      return {
        id: proj.id,
        title: proj.title,
        department: proj.department,
        status: proj.status,
        endDate: proj.endDate,
        totalTasks: pTasks.length,
        doneTasks: pDone,
        overdueTasks: pOverdue,
        completionRate: pRate,
        health,
      };
    });

    const workload = profileRows.map((member) => {
      const mTasks = allTasksRaw.filter((t) => t.assigneeId === member.id);
      const mOpen = mTasks.filter((t) => t.status !== 'done');
      const mDone = mTasks.filter((t) => t.status === 'done').length;
      const urgentOrHigh = mOpen.filter(
        (t) => t.priority === 'urgent' || t.priority === 'high',
      ).length;
      const mOverdue = mOpen.filter((t) => t.dueDate && t.dueDate < todayStr).length;

      return {
        userId: member.id,
        fullName: member.fullName || member.email,
        email: member.email,
        department: member.department,
        avatarUrl: member.avatarUrl,
        openTasks: mOpen.length,
        urgentOrHigh,
        overdueTasks: mOverdue,
        doneTasks: mDone,
      };
    });

    const profileMap = new Map(profileRows.map((p) => [p.id, serializeProfile(p)]));
    const taskTitleMap = new Map(allTasksRaw.map((t) => [t.id, t.title]));

    const recentActivity: ActivityLog[] = recentLogRows.map((l) => ({
      id: l.id,
      projectId: l.projectId,
      taskId: l.taskId,
      actorId: l.actorId,
      action: l.action,
      changes: (l.changes as Record<string, unknown>) ?? {},
      createdAt: toIso(l.createdAt) ?? new Date().toISOString(),
      actor: l.actorId ? profileMap.get(l.actorId) ?? null : null,
      taskTitle: l.taskId ? taskTitleMap.get(l.taskId) ?? null : null,
    }));

    const milestoneOrOverdueRaw = allTasksRaw
      .filter((t) => t.status !== 'done' && (t.isMilestone || (t.dueDate && t.dueDate <= todayStr)))
      .sort((a, b) => (a.dueDate ?? '9999-99-99').localeCompare(b.dueDate ?? '9999-99-99'))
      .slice(0, 8);

    const upcomingMilestones = await hydrateTasks(milestoneOrOverdueRaw);

    const pipelineCounts: Record<TaskStatus, number> = {
      backlog: 0,
      todo: 0,
      in_progress: 0,
      review: 0,
      done: 0,
    };
    for (const t of allTasksRaw) {
      pipelineCounts[t.status] = (pipelineCounts[t.status] ?? 0) + 1;
    }

    return {
      metrics: {
        activeProjects: nonArchivedProjects.filter((p) => p.status === 'active').length,
        totalTasks,
        openTasks,
        overdueTasks,
        completedTasks,
        completionRate,
      },
      pipelineCounts,
      projectHealth,
      workload,
      recentActivity,
      upcomingMilestones,
    };
  } catch (error) {
    throw dbError('Failed to compute dashboard summary', error);
  }
}
