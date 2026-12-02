# SM3 Flow — User Guide

Short guide for company team members.

## Sign in

1. Open the SM3 Flow URL provided by your administrator (for example `https://sm3-flow.vercel.app`).
2. Sign in with **work email and password**, or **Continue with Google** if your organisation enabled Google SSO in Supabase.
3. New accounts: use **Create account**, then confirm your email if Supabase requires confirmation.
4. If the workspace is **invite-only**, your email must already be invited by an administrator. Otherwise you will see an access-restricted message after sign-in.

## Navigation

- **Overview** — company dashboard: metrics, project health, workload, recent activity.
- **Projects** — projects you can access; open one to work on its tasks.
- **My Tasks** — tasks assigned to you across projects.
- **Team & Access** — administrators only: invitations, roles, workspace policy.

Use **⌘K / Ctrl+K** for quick search and commands.

## Working with tasks

Views inside a project:

- **Kanban** — drag cards between backlog, todo, in progress, review, done.
- **List** — dense table-style list with filters.
- **Calendar** — tasks by due date.

Open a task to edit details, priority, assignee, due date, tags, subtasks, comments, and attachments.

## AI helpers

When enabled by your organisation (`GEMINI_API_KEY` configured):

- **Executive brief** on Overview (managers/admins).
- **My focus** on My Tasks — suggested order for today.
- **Plan with AI** on a project — generate a task plan, review, then commit.
- **Break down** on a task — improve description and suggest subtasks.

## Install as an app (PWA)

On supported browsers, use the install control on the sign-in screen or the browser install prompt to add SM3 Flow to your desktop or phone.

## Tips

- Keep due dates and priorities current so the dashboard and AI focus stay accurate.
- Use milestones for important delivery checkpoints.
- Prefer comments for discussion so history stays on the task.
- If you cannot access the workspace, contact your administrator rather than creating another account.
