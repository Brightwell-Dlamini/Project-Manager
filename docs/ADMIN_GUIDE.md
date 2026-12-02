# SM3 Flow — Administrator Guide

Internal guide for workspace administrators.

## Roles

| Role | Capabilities |
|------|----------------|
| **Admin** | Full access: team management, invitations, workspace settings, project create/update/delete, all AI features, activity export |
| **Manager** | Create and update projects, manage project members, use AI project planning |
| **Member** | View assigned projects, work on tasks, use personal focus AI |

## First-time setup

1. Set production environment variables (see README and `.env.example`).
2. Apply schema (`supabase/schema.sql` or `npm run db:push`). Schema bootstrap can also create tables on first authenticated request if the DB is empty.
3. Sign in once with the intended admin account so a profile is created.
4. **First user in an empty workspace is automatically promoted to `admin`.** To promote someone later:
   ```sql
   UPDATE profiles SET role = 'admin' WHERE email = 'you@company.com';
   ```
   Or use `scripts/promote-admin.sql`.
5. Under **Team & Access**, set company name, require-invite, and allowed domains.

## Sign-in model (Supabase Auth)

- Email/password and optional Google OAuth.
- Configure **Site URL** and **Redirect URLs** in Supabase Authentication to include your production host (e.g. `https://sm3-flow.vercel.app`).
- Enable Google under Supabase Auth providers if you want SSO.

## Invitations (manual onboarding)

There is no automatic invitation email yet. Recommended flow:

1. Admin creates an invitation in **Team & Access** (email, role, department).
2. Admin notifies the person (email/chat) with the app URL and that they should sign up/sign in with **that exact email**.
3. On first successful auth, the invitation is accepted and role/department are applied.
4. Prefer **invite-only** (`require_invite = true`) for controlled rollout.
5. Optionally restrict `allowed_domains` to company domains.

See also `docs/ONBOARDING.md`.

## Team management

- Update role, department, or deactivate users from **Team & Access**.
- You cannot deactivate your own admin account.
- Deactivated users cannot enter the workspace after token verification.

## Projects

- Managers and admins create projects.
- Assign members as lead, contributor, or viewer.
- Archive projects when complete if history must be retained; only admins can permanently delete.

## AI features (SM3 Intelligence)

Requires `GEMINI_API_KEY` on the server.

- Executive brief, My focus, AI project plan, task breakdown.

## Attachments

- Production storage needs Supabase Storage (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, bucket `task-attachments`).
- Blocked types: executables, scripts, HTML, SVG, JS, etc.
- Size limits: ~4 MB on Vercel, 10 MB on Node.

## Activity export

Admins can download recent workspace activity as CSV:

`GET /api/admin/activity-export` (authenticated as admin)

## Operational checks

- Health: `GET /api/health` — expect `{ ok: true, service: "sm3-flow" }`.
- Structured logs (`service: sm3-flow`) on Vercel/host.
- Rotate Supabase service role and Gemini keys per company policy.

## Support

Contact the platform owner (repository maintainer) for incidents and access issues.
