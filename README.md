# SM3 Flow — Internal Project Management System

**SM3 Flow** is a production-oriented internal project and task management platform for company teams. It provides role-based access control, multi-view task boards (Kanban, list, calendar), real-time collaboration, file attachments, activity history, and Gemini-powered operational intelligence.

Repository: `Brightwell-Dlamini/Project-Manager`  
Primary brand: **SM3 Flow**  
Live: **https://sm3-flow.vercel.app**

---

## Features

- **Workspace access control** — Admin / Manager / Member roles, invitations, optional domain restrictions
- **Projects** — Status tracking, membership (`lead` / `contributor` / `viewer`), archival
- **Tasks & subtasks** — Full lifecycle, priorities, assignees, due dates, tags, milestones, comments, attachments
- **Views** — Kanban, list, calendar, personal My Tasks, company dashboard
- **Real-time** — WebSocket (Node) with polling fallback on Vercel
- **SM3 Intelligence (AI)** — Executive brief, personal focus plan, AI project planning, task breakdown (Gemini, server-side only)
- **PWA** — Installable, offline awareness
- **Storage** — Local filesystem (dev) or Supabase Storage (production / Vercel)
- **Admin activity export** — CSV download of recent workspace activity

---

## Documentation

| Document | Audience |
|----------|----------|
| [README](./README.md) (this file) | Engineers / operators |
| [Admin Guide](./docs/ADMIN_GUIDE.md) | Workspace administrators |
| [User Guide](./docs/USER_GUIDE.md) | All team members |
| [Onboarding](./docs/ONBOARDING.md) | Admins inviting staff |
| [Announcement template](./docs/ANNOUNCEMENT_TEMPLATE.md) | Company-wide rollout message |
| [Launch Checklist](./docs/LAUNCH_CHECKLIST.md) | Go-live owners |

---

## Tech Stack

| Layer        | Technology                                      |
|--------------|-------------------------------------------------|
| Frontend     | React 19, Vite 8, Tailwind CSS 4, Lucide, dnd-kit |
| Backend      | Express, TypeScript, tsx                        |
| Database     | PostgreSQL (Drizzle ORM) + Supabase             |
| Auth         | Supabase Authentication                         |
| AI           | Google Gemini (`@google/genai`)                 |
| Files        | Local `uploads/` or Supabase Storage            |
| Deployment   | Vercel (serverless) + optional long-running Node |

---

## Prerequisites

- Node.js 22+
- Supabase project (PostgreSQL, Authentication, Storage)
- Gemini API key (for AI features)

---

## Environment Variables

Copy `.env.example` to `.env` and populate. Never commit `.env` or service-role keys.

---

## Database Setup

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the SQL Editor (idempotent), or `npm run db:push`.
3. Promote an admin if needed: `scripts/promote-admin.sql`.

---

## Local Development

```bash
npm install
npm run dev          # Express + Vite on port 3000
npm run build
npm run lint
npm run db:push
```

---

## Deployment (Vercel)

1. Connect the GitHub repository to a Vercel project.
2. Set environment variables from `.env.example`.
3. In Supabase → Authentication → URL Configuration, add the Vercel URL to Site URL and Redirect URLs.
4. Deploy. See `vercel.json` for SPA rewrites and API routing.

---

## Security Posture

- Supabase Auth JWT verification on protected routes
- Role-based middleware (`requireAuth`, `requireManagerOrAdmin`, `requireAdmin`)
- Zod validation on mutation payloads
- Attachment type blocking and size limits
- Security response headers and request IDs
- Structured JSON logging

---

## Production Readiness Checklist

- [x] Core domain model and RBAC
- [x] API surface with validation
- [x] Dashboard + multi-view task UI
- [x] AI features (server-side)
- [x] PWA assets
- [x] Health endpoint
- [x] Security headers & structured logging
- [x] Documentation (Admin, User, Onboarding, Launch)
- [x] Admin activity CSV export
- [x] Launch checklist + announcement template
- [ ] Automated tests (deferred)
- [ ] Rate limiting (deferred)
- [ ] Full observability stack (deferred)
- [ ] Operator completion of Launch Checklist against live env

---

## Support & Ownership

Internal system. For operational issues, contact the platform owner (repository maintainer).

*SM3 Flow — focused delivery for internal teams.*
