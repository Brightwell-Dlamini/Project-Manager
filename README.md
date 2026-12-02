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

## Tech Stack

| Layer        | Technology                                      |
|--------------|-------------------------------------------------|
| Frontend     | React 19, Vite 8, Tailwind CSS 4, Lucide, dnd-kit |
| Backend      | Express, TypeScript, tsx                        |
| Database     | PostgreSQL (Drizzle ORM) + Supabase             |
| Auth         | Firebase Authentication                         |
| AI           | Google Gemini (`@google/genai`)                 |
| Files        | Local `uploads/` or Supabase Storage            |
| Deployment   | Vercel (serverless) + optional long-running Node |

---

## Prerequisites

- Node.js 20+ (or Bun)
- PostgreSQL database (Supabase recommended)
- Firebase project (Authentication enabled)
- Gemini API key (for AI features)
- Supabase project with Storage (required for production file attachments on Vercel)

---

## Environment Variables

Copy `.env.example` to `.env` and populate:

```bash
cp .env.example .env
```

### Required for core operation

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | Supabase Transaction Pooler connection string (port 6543, `?pgbouncer=true`) |
| Firebase client vars | `VITE_FIREBASE_*` (or rely on `firebase-applet-config.json`) |
| `FIREBASE_PROJECT_ID` | Optional override for Admin SDK |

### Required for production features

| Variable | Description |
|----------|-------------|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key (server only) |
| `SUPABASE_STORAGE_BUCKET` | Defaults to `task-attachments` |
| `GEMINI_API_KEY` | Server-side only; enables SM3 Intelligence |
| `APP_URL` | Public application URL |

Never commit `.env` or service-role keys.

---

## Database Setup

1. Create a Supabase project (or any PostgreSQL instance).
2. Run the schema once:

```bash
# In Supabase SQL Editor, paste and execute:
# supabase/schema.sql
```

Alternatively, with Drizzle (after configuring `DATABASE_URL`):

```bash
npm run db:push
```

The schema is idempotent and safe to re-run.

---

## Local Development

```bash
npm install
npm run dev          # starts Express + Vite on port 3000
```

Other useful scripts:

```bash
npm run build        # production frontend build
npm run lint         # TypeScript check (tsc --noEmit)
npm run db:push      # push schema via Drizzle Kit
npm start            # production-style Node server (after build)
```

---

## Deployment (Vercel)

1. Connect the GitHub repository to a Vercel project.
2. Set all environment variables in the Vercel dashboard (including `DATABASE_URL` pooler URL, Supabase keys, `GEMINI_API_KEY`).
3. Ensure Firebase Authentication authorized domains include your Vercel domain.
4. Deploy. The `vercel.json` configuration handles SPA rewrites and serverless API routing (`/api/*` → `api/index.ts`).

**Notes:**
- Realtime falls back to polling on Vercel.
- File attachments require Supabase Storage configuration; local filesystem uploads are not available in the serverless runtime.
- Set `maxDuration` is already configured for the API function (30s).

---

## Security Posture

- Firebase ID token verification on every protected route
- Role-based middleware (`requireAuth`, `requireManagerOrAdmin`, `requireAdmin`)
- Zod validation on all mutation payloads
- Attachment type blocking (executables, scripts, HTML, SVG, JS, etc.) and size limits
- Security response headers (X-Content-Type-Options, X-Frame-Options, Referrer-Policy, etc.)
- Trust proxy enabled for correct client IP behind Vercel/load balancers
- Service-role keys and Gemini key remain server-side only

Recommended next hardening steps for company rollout: rate limiting, structured audit export, secret rotation policy, and vulnerability scanning in CI.

---

## Project Structure (high level)

```
src/
  components/     # UI (auth, dashboard, projects, tasks, team, views, pwa)
  contexts/       # AuthContext
  db/             # Drizzle schema, repository, connection
  hooks/          # realtime, PWA, online status
  lib/            # AI, API client, Firebase, storage, validations, logger
  middleware/     # auth, security
  server/         # createApp (Express routes)
  types/          # domain types
api/              # Vercel serverless entry
supabase/         # schema.sql
server.ts         # Node entry (dev + production static)
```

---

## Production Readiness Checklist

- [x] Core domain model and RBAC
- [x] API surface with validation
- [x] Dashboard + multi-view task UI
- [x] AI features (server-side)
- [x] PWA assets
- [x] Health endpoint
- [x] Security headers & structured logging foundation
- [x] Documentation (this README)
- [ ] Automated tests (unit / integration)
- [ ] Rate limiting
- [ ] Full observability (metrics / tracing)
- [ ] Formal migration history beyond schema.sql
- [ ] Accessibility audit sign-off
- [ ] Staging environment + backup verification

---

## Support & Ownership

Internal system. For operational issues, contact the platform owner (repository maintainer).

---

*SM3 Flow — focused delivery for internal teams.*
