# SM3 Flow — Internal Project Management System

**SM3 Flow** is a production-oriented internal project and task management platform for company teams. It provides role-based access control, multi-view task boards (Kanban, list, calendar), real-time collaboration, file attachments, activity history, and Gemini-powered operational intelligence.

Repository: `Brightwell-Dlamini/Project-Manager`  
Primary brand: **SM3 Flow**

---

## Features

- **Workspace access control** — Admin / Manager / Member roles, invitations, optional domain restrictions
- **Projects** — Status tracking, membership (`lead` / `contributor` / `viewer`), archival
- **Tasks & subtasks** — Full lifecycle, priorities, assignees, due dates, tags, milestones, comments with mentions, attachments
- **Views** — Kanban, list, calendar, personal My Tasks, company dashboard with health and workload analytics
- **Real-time** — WebSocket (Node) with polling fallback on Vercel
- **SM3 Intelligence (AI)** — Executive brief, personal focus plan, AI project planning, task breakdown (Gemini, server-side only)
- **PWA** — Installable, offline awareness
- **Storage** — Local filesystem (dev) or Supabase Storage (production / Vercel)

---

## Documentation

| Document | Audience |
|----------|----------|
| [README](./README.md) (this file) | Engineers / operators |
| [Admin Guide](./docs/ADMIN_GUIDE.md) | Workspace administrators |
| [User Guide](./docs/USER_GUIDE.md) | All team members |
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
- Supabase project (PostgreSQL database, Authentication, and Storage)
- Gemini API key (for AI features)

---

## Environment Variables

Copy `.env.example` to `.env` and populate. See `.env.example` for the full list.

Never commit `.env` or service-role keys.

---

## Database Setup

1. Create a Supabase project (or any PostgreSQL instance).
2. Run `supabase/schema.sql` in the SQL Editor (idempotent).
3. Or: `npm run db:push` after setting `DATABASE_URL`.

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
2. Set environment variables in the Vercel dashboard (`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`).
3. In **Supabase → Authentication → URL Configuration**, add your Vercel URL (`https://your-app.vercel.app`) to **Site URL** and **Redirect URLs** (and enable Google under **Providers** if using Google SSO).
4. Deploy. See `vercel.json` for SPA rewrites and API routing.

---

## Security Posture

- Supabase Auth JWT verification (`getUser`) on protected routes
- Role-based middleware (`requireAuth`, `requireManagerOrAdmin`, `requireAdmin`)
- Zod validation on mutation payloads
- Attachment type blocking and size limits
- Security response headers and request IDs
- Structured JSON logging

---

## Production Readiness Checklist

- [x] Core domain model and RBAC
- [x] API surface with validation (modular routes restored)
- [x] Dashboard + multi-view task UI
- [x] AI features (server-side)
- [x] PWA assets
- [x] Health endpoint
- [x] Security headers & structured logging
- [x] Documentation (README, Admin Guide, User Guide)
- [x] Launch checklist (Phase 6)
- [ ] Automated tests (deferred)
- [ ] Rate limiting (deferred)
- [ ] Full observability stack (deferred)
- [ ] Staging environment + backup verification (operator action)

---

## Support & Ownership

Internal system. For operational issues, contact the platform owner (repository maintainer).

*SM3 Flow — focused delivery for internal teams.*
