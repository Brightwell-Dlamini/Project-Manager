# SM3 Flow — Company Launch Checklist (Phase 6)

Use this checklist for controlled production rollout.

## A. Infrastructure

- [ ] Supabase project created (production)
- [ ] Schema applied (`supabase/schema.sql` or `npm run db:push`)
- [ ] Supabase Storage bucket `task-attachments` (private) available
- [ ] Supabase Auth enabled (Email/Password and optional Google OAuth provider)
- [ ] Supabase Authentication Redirect URLs include production Vercel host
- [ ] Vercel project linked to `Brightwell-Dlamini/Project-Manager`
- [ ] All production env vars set (see `.env.example` / README)
- [ ] `GET /api/health` returns `ok: true` on production URL

## B. Access policy

- [ ] First admin profile exists and role = `admin`
- [ ] Workspace company name set
- [ ] Decision: invite-only vs open within allowed domains
- [ ] `allowed_domains` configured if required
- [ ] Pilot users invited (small group)

## C. Pilot (1–2 weeks recommended)

- [ ] Pilot team can sign in and see Overview
- [ ] Create project, add members, create tasks, move on Kanban
- [ ] Comments and attachments verified (if Storage configured)
- [ ] AI features tested with real Gemini key
- [ ] PWA install tested on company devices
- [ ] Collect feedback (UX, missing fields, permissions)

## D. Company-wide rollout

- [ ] Address pilot feedback
- [ ] Invite remaining staff / enable domain policy
- [ ] Short announcement with link to User Guide
- [ ] Nominate support contact / channel
- [ ] Confirm backup / retention settings on Supabase

## E. Post-launch (first 2 weeks)

- [ ] Monitor `/api/health` and error logs daily
- [ ] Watch for auth or invite issues
- [ ] Track AI quota / rate limits if usage is high
- [ ] Schedule first access review (roles and deactivated users)

## Sign-off

| Role | Name | Date |
|------|------|------|
| Platform owner | | |
| Business sponsor | | |
