# SM3 Flow — Company Launch Checklist (Phase 6)

Controlled production rollout. Live app: **https://sm3-flow.vercel.app**

## A. Infrastructure

- [ ] Supabase project (production) created
- [ ] Schema applied (`supabase/schema.sql` or `npm run db:push`)
- [ ] Storage bucket `task-attachments` created and **private**
- [ ] Supabase Auth: Email enabled; Google optional
- [ ] Auth **Site URL** + **Redirect URLs** include production host
- [ ] Vercel project linked to `Brightwell-Dlamini/Project-Manager`
- [ ] Env vars set on Vercel (see `.env.example`):
  - [ ] `DATABASE_URL`
  - [ ] `SUPABASE_URL` / `SUPABASE_ANON_KEY`
  - [ ] `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`
  - [ ] `SUPABASE_SERVICE_ROLE_KEY`
  - [ ] `GEMINI_API_KEY` (if AI required at launch)
  - [ ] `APP_URL`
- [ ] `GET https://sm3-flow.vercel.app/api/health` returns `ok: true`

## B. Access policy

- [ ] First admin exists (`role = admin`) — first user auto-admin, or `scripts/promote-admin.sql`
- [ ] Workspace company name set in Team & Access
- [ ] Decision recorded: invite-only vs domain allowlist vs both
- [ ] `allowed_domains` / `require_invite` configured
- [ ] Pilot users invited (see `docs/ONBOARDING.md`)

## C. Pilot (1–2 weeks)

- [ ] Pilot team signs in and reaches Overview
- [ ] Create project, members, tasks, Kanban moves
- [ ] Comments and attachments verified
- [ ] AI features tested (if key present)
- [ ] PWA install on at least one desktop and one phone
- [ ] Feedback collected (permissions, empty states, missing fields)

## D. Company-wide rollout

- [ ] Pilot feedback addressed
- [ ] Remaining staff invited / domain policy enabled
- [ ] Announcement sent (`docs/ANNOUNCEMENT_TEMPLATE.md`)
- [ ] User Guide shared
- [ ] Support contact / channel named
- [ ] Supabase backup / retention confirmed

## E. Post-launch (first 2 weeks)

- [ ] Daily glance at `/api/health` and Vercel error logs
- [ ] Watch auth/invite failures
- [ ] Watch Gemini quota if AI usage is high
- [ ] First access review (roles, deactivated users)
- [ ] Optional: export activity CSV via `/api/admin/activity-export`

## Sign-off

| Role | Name | Date |
|------|------|------|
| Platform owner | | |
| Business sponsor | | |
