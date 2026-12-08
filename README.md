# Da Ace Cribs Logs

Production-grade internal web application for **Da Ace Cribs** where realtors self-register and submit one daily field log (auto-dated server-side in `Africa/Lagos`), and a Super Admin monitors submissions in real time, edits/reverts immutable log versions, records company-wide fuel spend in integer kobo, and streams branded Liquid Glass PDF reports.

---

## Architecture (Modular Monolith)

- **Framework:** Next.js 15 (App Router) + TypeScript + Tailwind CSS (PWA-ready, mobile-first Liquid Glass design system)
- **Database:** PostgreSQL + Prisma ORM (parameterized queries only)
- **Authentication:** Auth.js v5 with **PostgreSQL-backed sessions** (instant session revocation on logout, password reset, or deactivation) + Argon2id password hashing
- **PDF Generation:** Server-side streamed PDFs via `pdf-lib` + built-in async background job queue for large exports
- **Real-Time:** Server-Sent Events (SSE) with automatic 5-second short-polling fallback
- **Modules (`src/modules/`):**
  - `auth` — Self sign-up, Argon2id, bot protection, email verification, optional domain allowlist, approval/rejection/deactivation, lockout, password reset, DB-backed sessions, server-side RBAC
  - `logs` — Realtor daily log creation (server-side `Africa/Lagos` date, `Idempotency-Key`, unique `(realtorId, logDate)`, 24h edit window), Super Admin dashboard/filters/cursor pagination, immutable `LogVersion` snapshots & non-destructive revert
  - `fuel` — Super Admin-only company fuel tracking in integer kobo, strictly append-only history (hidden by default in UI), non-destructive revert
  - `reports` — Branded Da Ace Cribs Liquid Glass PDF renderer (`public/brand/da-ace-cribs-logo.png`), streaming endpoint, background job queue
  - `realtime` — Event bus with replay buffer, SSE stream, short-polling watermark fallback
  - `audit` — Immutable `AuditEvent` logging

---

## Local Development Setup

### 1. Configure Environment Variables

```bash
cp .env.example .env
```

Review `.env` and set:
- `AUTH_SECRET` — generate with `openssl rand -base64 32`
- `DATABASE_URL` — PostgreSQL connection string (Supabase transaction-mode pooler with `?pgbouncer=true`, or local Postgres)
- `DIRECT_URL` — PostgreSQL direct/session-mode connection string used by Prisma migrations
- `SUPER_ADMIN_NAME`, `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PHONE`, `SUPER_ADMIN_PASSWORD` (min 10 chars)
- **Optional auto-approval allowlist:** set `COMPANY_EMAIL_DOMAIN_ALLOWLIST="daacecribs.com"` to auto-activate matching domains (email verification is still required); leave blank to require manual Super Admin approval for all sign-ups.
- **Optional Cloudflare Turnstile bot protection:** set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. Built-in honeypot, form-timing, and rate limiting are always active.

### 2. Start PostgreSQL & Local Email Inbox (Docker Compose)

```bash
docker compose up -d postgres mailpit
```

Mailpit captures outgoing verification and password-reset emails at `http://localhost:8025`. *(If running without Mailpit locally, set `SMTP_HOST=""` in `.env` to log verification/reset links directly in the server console.)*

### 3. Install, Generate, Migrate, Seed, and Run

```bash
npm install
npm run prisma:generate
npm run prisma:deploy
npm run prisma:seed
npm run dev
```

Open `http://localhost:3000`:
- `/` opens directly to the **Realtor Sign-Up** page (with **"Already registered? Log in"** linking to `/login`).
- `/login` signs in Realtors (`/realtor`) and the seeded Super Admin (`/admin`).

---

## REST API Overview (`/api/v1`)

All endpoints return consistent `{ code, message }` errors on failure, validate payloads with Zod, attach `x-request-id` + structured JSON logs, enforce CSRF origin checks on mutations, and enforce server-side RBAC:

| Area | Endpoints | Access |
| --- | --- | --- |
| Health | `GET /api/v1/health` | Public |
| Auth | `POST /api/v1/auth/{signup, verify-email, resend-verification, login, logout, forgot-password, reset-password}`, `GET /api/v1/auth/me` | Public / Auth |
| Realtor Logs | `GET /api/v1/logs/today`, `POST /api/v1/logs` (`Idempotency-Key`), `GET /api/v1/logs/mine`, `GET/PATCH /api/v1/logs/[id]` | `REALTOR` (own logs; 24h edit) / `SUPER_ADMIN` |
| Admin Dashboard & Logs | `GET /api/v1/admin/dashboard`, `GET /api/v1/admin/logs`, `GET /api/v1/admin/logs/[id]/versions`, `POST /api/v1/admin/logs/[id]/revert` | `SUPER_ADMIN` only |
| Admin Realtors | `GET /api/v1/admin/realtors`, `POST /api/v1/admin/realtors/[id]/{approve, reject, deactivate, reactivate}` | `SUPER_ADMIN` only |
| Admin Fuel | `GET/POST /api/v1/admin/fuel` (`Idempotency-Key`), `GET /api/v1/admin/fuel/history`, `POST /api/v1/admin/fuel/[id]/revert` | `SUPER_ADMIN` only |
| Admin PDF Reports | `GET /api/v1/admin/reports/{preview, pdf}`, `POST /api/v1/admin/reports/jobs`, `GET /api/v1/admin/reports/jobs/[jobId]`, `GET /api/v1/admin/reports/jobs/[jobId]/download` | `SUPER_ADMIN` only |
| Admin Real-Time | `GET /api/v1/admin/realtime/stream` (SSE), `GET /api/v1/admin/realtime/poll` | `SUPER_ADMIN` only |

---

## Testing & Verification

```bash
npm run typecheck   # Strict TypeScript check
npm run lint        # ESLint
npm run test        # Unit, route, security, and live PostgreSQL E2E tests
npm run build       # Production Next.js build
```

---

## Production Deployment (Recommended: GitHub + Vercel + Supabase PostgreSQL)

> **Do NOT deploy to GitHub Pages** — GitHub Pages only hosts static files and cannot run Next.js API routes, authentication, PDF streaming, or PostgreSQL. Use **Vercel** (full Next.js backend support) connected to a **Supabase** hosted PostgreSQL database.

### Step 1 — Create a Hosted PostgreSQL Database on Supabase
1. Sign in to [supabase.com](https://supabase.com), create a project (e.g. `da-ace-cribs-logs`), and open **Connect → ORMs → Prisma**.
2. Copy BOTH connection strings from the Supabase dashboard (replacing `[YOUR-PASSWORD]` with your database password, URL-encoding any special characters like `@` → `%40`):
   - **Transaction-mode pooler** (port `6543`, ending in `?pgbouncer=true`) → set as `DATABASE_URL`
   - **Session-mode pooler** (port `5432`, used by Prisma migrations) → set as `DIRECT_URL`

### Step 2 — Push This Repository to GitHub
```bash
git remote add origin https://github.com/YOUR_USERNAME/da-ace-cribs-logs.git
git push -u origin main
```

### Step 3 — Deploy on Vercel
1. Go to [vercel.com/new](https://vercel.com/new), import your GitHub repository `da-ace-cribs-logs`, and keep the default **Next.js** framework settings (`vercel.json` is already included).
2. Under **Settings → Environment Variables**, add the following variables (for Production & Preview):

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Supabase **transaction-mode pooler** URL (`:6543/postgres?pgbouncer=true`) |
| `DIRECT_URL` | Yes | Supabase **session-mode pooler** URL (`:5432/postgres`, used for migrations) |
| `AUTH_SECRET` | Yes | Random 32+ byte secret (`openssl rand -base64 32`) |
| `APP_URL` | Yes | Production URL, e.g. `https://da-ace-cribs-logs.vercel.app` |
| `AUTH_URL` | Yes | Same as `APP_URL` |
| `SUPER_ADMIN_NAME` | Seed | Full name for initial Super Admin |
| `SUPER_ADMIN_EMAIL` | Seed | Login email for initial Super Admin |
| `SUPER_ADMIN_PHONE` | Seed | Phone number for initial Super Admin |
| `SUPER_ADMIN_PASSWORD` | Seed | Strong password (min 10 chars) for initial Super Admin |
| `SMTP_HOST` | Yes (prod) | SMTP host (e.g. Resend, Postmark, SendGrid, Brevo) |
| `SMTP_PORT` | Yes (prod) | Usually `587` (or `465` with `SMTP_SECURE="true"`) |
| `SMTP_SECURE` | Optional | `"true"` for port 465, `"false"` for STARTTLS 587 |
| `SMTP_USER` | Yes (prod) | SMTP username / API key user |
| `SMTP_PASS` | Yes (prod) | SMTP password / API key |
| `EMAIL_FROM` | Yes (prod) | Verified sender, e.g. `Da Ace Cribs Logs <no-reply@daacecribs.com>` |
| `COMPANY_EMAIL_DOMAIN_ALLOWLIST` | Optional | Comma-separated domains to auto-approve; leave empty for manual approval |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Optional | Cloudflare Turnstile site key for sign-up bot protection |
| `TURNSTILE_SECRET_KEY` | Optional | Cloudflare Turnstile secret key |

3. Click **Deploy**.

### Step 4 — Run Migrations & Seed the Super Admin Against Supabase
From your local terminal (with `DATABASE_URL`, `DIRECT_URL`, and `SUPER_ADMIN_*` set in `.env`):
```bash
npx prisma migrate deploy
npm run prisma:seed
```
Then visit `https://your-app.vercel.app/api/v1/health` to confirm `"status": "ok"` and `"database": "connected"`.

---

### Alternative — Single VPS (Docker Compose + Reverse Proxy)

1. Provision an Ubuntu/Debian VPS with Docker and Caddy (or Nginx + Let's Encrypt).
2. Clone the repo and create a production `.env` with strong `AUTH_SECRET`, strong `POSTGRES_PASSWORD`, `NODE_ENV="production"`, `APP_URL="https://logs.daacecribs.com"`, `AUTH_URL="https://logs.daacecribs.com"`, and production SMTP credentials.
3. Start PostgreSQL, run migrations + Super Admin seed, and start the app + nightly backup container:
   ```bash
   docker compose up -d postgres
   docker compose run --rm app npm run prisma:deploy
   docker compose run --rm app npm run prisma:seed
   docker compose --profile backups up -d app backup
   ```
4. Configure HTTPS reverse proxy (example **Caddyfile** — automatic TLS + SSE streaming):
   ```caddy
   logs.daacecribs.com {
       reverse_proxy 127.0.0.1:3000 {
           flush_interval -1
       }
   }
   ```
   *(If using Nginx, ensure `proxy_buffering off;` and `proxy_read_timeout 3600s;` on `/api/v1/admin/realtime/stream` so SSE streams without buffering.)*

### Option 2 — Managed Platform (Render / Railway / Fly.io + Neon / Supabase / RDS)

1. Create a managed PostgreSQL database with SSL enabled (`?sslmode=require`) and automated daily backups.
2. Deploy this repo using the included [Dockerfile](Dockerfile) (or Node 20 buildpack):
   - **Build command:** `npx prisma generate && npm run build`
   - **Release/Pre-deploy command:** `npm run prisma:deploy`
   - **Start command:** `npm run start`
   - **Health check path:** `/api/v1/health`
3. Run `npm run prisma:seed` once after first deploy to create the initial Super Admin account from env vars.
4. Schedule a nightly cron job for `npm run maintenance:cleanup` to prune expired sessions and idempotency keys.

---

## Nightly Backups & Restore (RPO 24h / RTO 4h)

See the full operations runbook in [docs/BACKUP_AND_RESTORE.md](docs/BACKUP_AND_RESTORE.md).

Quick commands:
- **Linux/macOS backup:** `DIRECT_URL="..." ./scripts/backup-db.sh`
- **Windows backup:** `.\scripts\backup-db.ps1`
- **Verified restore:** `DIRECT_URL="..." ./scripts/restore-db.sh ./backups/<file>.dump`
- **Expired token cleanup:** `npm run maintenance:cleanup`

---

## Completed Deliverables

- [x] **Stage 1**: Schema, self sign-up, email verification, Super Admin approval/deactivation, Auth.js database-backed sessions, lockout, password reset, RBAC, Glass Design System
- [x] **Stage 2**: Daily log flow (realtor create/view/edit within 24h, Africa/Lagos server date, idempotency key)
- [x] **Stage 3**: Super Admin dashboard, filterable all-logs, editing + immutable version revert
- [x] **Stage 4**: Company fuel tracking (kobo integers, append-only history hidden by default)
- [x] **Stage 5**: Branded Da Ace Cribs Liquid Glass PDF reports with official company logo (server-side streamed + background jobs)
- [x] **Stage 6**: Real-time SSE updates with short-polling fallback
- [x] **Stage 7**: Security hardening, live PostgreSQL E2E tests, automated nightly backup/restore scripts & deployment docs
