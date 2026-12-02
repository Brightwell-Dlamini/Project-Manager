# SM3 Flow — Administrator Guide

Internal guide for workspace administrators.

## Roles

| Role | Capabilities |
|------|----------------|
| **Admin** | Full access: team management, invitations, workspace settings, project create/update/delete, all AI features |
| **Manager** | Create and update projects, manage project members, use AI project planning |
| **Member** | View assigned projects, work on tasks, use personal focus AI |

## First-time setup

1. Ensure production environment variables are set (see README and `.env.example`).
2. Run `supabase/schema.sql` (or `npm run db:push`) against the production database.
3. Sign in once with the intended admin account so a profile is created.
4. Promote that user to `admin` in the database if needed:
   ```sql
   UPDATE profiles SET role = 'admin' WHERE email = 'you@company.com';
   ```
5. Configure workspace settings (company name, require invite, allowed domains) under **Team & Access**.

## Invitations

- Prefer **invite-only** for company rollout (`require_invite = true`).
- Admins create invitations with role and department.
- Users must sign in with the invited email (Supabase email/password or Google sign-in).
- Optional: restrict `allowed_domains` to your company domain(s).

## Team management

- Update role, department, or deactivate users from **Team & Access**.
- You cannot deactivate your own admin account.
- Deactivated users cannot authenticate into the workspace.

## Projects

- Managers and admins create projects.
- Assign members with roles: lead, contributor, viewer.
- Archive projects when complete rather than deleting when history must be retained.
- Only admins can permanently delete projects.

## AI features (SM3 Intelligence)

Requires `GEMINI_API_KEY` on the server.

- **Executive brief** — dashboard-level priorities and risks.
- **My focus** — personal daily prioritisation.
- **AI project plan** — generate and commit task breakdowns (manager+).
- **Task breakdown** — refine description and suggest subtasks.

## Attachments

- Production file storage requires Supabase Storage (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`).
- Blocked types: executables, scripts, HTML, SVG, JS, etc.
- Size limits: ~4 MB on Vercel, 10 MB on Node.

## Operational checks

- Health: `GET /api/health` — expect `{ ok: true, service: "sm3-flow" }`.
- Logs: structured JSON lines (`service: sm3-flow`) on the host / Vercel.
- Rotate Supabase service role and Gemini keys according to company policy.

## Support

Contact the platform owner (repository maintainer) for incidents and access issues.
