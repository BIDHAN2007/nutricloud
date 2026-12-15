# NutriCloud — Multi-Tenant Hospital Management & Clinical Nutrition SaaS

Real, production-shaped software: **no mocks, no fake auth, no simulated telemetry**. Every provider integration (OTP, email, SMS, AI, OAuth) is a real SDK call that **disables cleanly with a loud warning when unconfigured — never faked**.

## Stack

| Layer | Tech |
| --- | --- |
| Web & PWA | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Framer Motion, Zustand, PWA offline shell (`sw.js`) |
| API | NestJS 11, Express, PostgreSQL 17 (Prisma), Redis 7 (`REDIS_MODE=redis`) or serverless in-memory mode (`REDIS_MODE=memory`) |
| Mobile APK | Kotlin Android WebView wrapper (`android/`) + automated GitHub Actions APK builder (`.github/workflows/android-apk.yml`) |
| MCP | Official `@modelcontextprotocol/sdk`, streamable HTTP + stdio transports |
| AI | OpenAI SDK streaming chat completions with role-scoped tool calling & PHI redaction |
| Shared | Zod contracts, RBAC matrix, ICMR-NIN nutrition science |

## Monorepo layout

```
apps/
  api/       NestJS REST + WebSocket + AI agent + serverless export
  web/       Next.js 15 PWA + /api/v1 serverless NestJS bridge (deploys to Vercel)
  mcp/       MCP server (port 4001; stdio also supported)
android/     Kotlin Android WebView wrapper (builds APK via GitHub Actions)
packages/
  shared/    Zod schemas, RBAC matrix, error codes, nutrition calculators
  database/  Prisma schema, migrations, deterministic seed
  mcp-tools/ 21 tools + executeTool() policy gate (shared by AI & MCP)
docker/      Production Dockerfiles
infra/       Postgres backup script
```

## Deploy as One Vercel Project + PostgreSQL (Supabase / Neon)

1. Import this repository in **Vercel** (`Root Directory: apps/web`).
2. Provision a PostgreSQL database (Supabase or Neon) and apply migrations in `packages/database`:
   ```bash
   DIRECT_URL="..." DATABASE_URL="..." npx prisma migrate deploy
   ```
3. Set Vercel Environment Variables:
   - `DATABASE_URL` — PostgreSQL connection string (pooled for runtime)
   - `ACCESS_TOKEN_SECRET` — 64-char random hex (`openssl rand -hex 32`)
   - `WEBHOOK_ENCRYPTION_KEY` — 64-char random hex (`openssl rand -hex 32`)
   - `REDIS_MODE` — `memory` (runs Auth/RBAC/Patients/Menu/Orders/Billing/Staff/AI without an external Redis server)
   - Optional providers: `OPENAI_API_KEY`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID_MOBILE_LOGIN`, `GOOGLE_CLIENT_ID`
4. Deploy and check `GET /api/v1/health/ready` → `{"status":"ready"}`.

## Build Android WebView APK (Cloud Build via GitHub Actions)

1. Push this repo to GitHub.
2. Open **Actions → Build Android WebView APK → Run workflow**, and pass your live Vercel HTTPS URL in `app_url` (or set repository variable `NUTRICLOUD_WEB_URL`).
3. Download the compiled `nutricloud-android-apk` (`app-debug.apk`) directly from the workflow artifacts.

## Demo Logins (After Seeding)

- **Hospital Admin (Apollo Nagpur):** `admin.apollo@nutricloud.example.in` / `ChangeMe#2024`
- **Dietitian (Apollo Nagpur):** `sharma.r@nutricloud.example.in` / `ChangeMe#2024`
- **Hospital Admin (Fortis Mumbai — tenant isolation demo):** `admin.fortis@nutricloud.example.in` / `ChangeMe#2024`

> For real production use, skip demo seeding and run `node scripts/bootstrap-prod.mjs` instead.

## Quick start (local full-stack with Docker)

```bash
# 1. Prereqs: Node 24, PostgreSQL 17, Redis 7 (or docker compose up)
docker compose up -d postgres redis

# 2. Install
npm install

# 3. Configure
cp .env.example .env   # set DATABASE_URL, REDIS_URL, ACCESS_TOKEN_SECRET (32+ chars)

# 4. Migrate + seed (hash of demo password 'ChangeMe#2024' goes into SEED_DEMO_PASSWORD_HASH)
cd packages/database
npx tsx src/seed/hash-password.ts 'ChangeMe#2024'   # prints the argon2 hash
SEED_DEMO_PASSWORD_HASH=<hash> DATABASE_URL=... npx tsx src/seed/main.ts
# kitchen seed: 18-dish menu catalogue (5 diet types) for both hospitals + 4 sample orders
SEED_DEMO_PASSWORD_HASH=<hash> DATABASE_URL=... npx tsx src/seed/kitchen.ts
cd ../..

# 5. Run
npm run dev           # API :4000 + web :3000
npm run dev:mcp       # MCP :4001 (needs ACCESS_TOKEN_SECRET to match the API)
```

**Demo logins (after seeding):** `admin.apollo@nutricloud.example.in` / `admin.fortis@nutricloud.example.in` / `sharma.r@nutricloud.example.in` (dietitian) — password `ChangeMe#2024`. Two hospitals (Apollo Nagpur, Fortis Mumbai) are seeded for tenant-isolation demos.

## What was verified live (not claimed — tested)

- **Authentication**: password login, argon2id hashing, session issuance + refresh rotation, logout-all, 401/403/429 semantics, lockout after repeated failures.
- **Tenant isolation**: Hospital B reading/updating Hospital A records by ID → `403 TENANT_VIOLATION` (guard layer) and `NOT_FOUND` (tool layer). Verified from live HTTP, WS and MCP.
- **RBAC**: dietitian rejected on staff directory; only doctors/admins approve diet plans; author cannot approve own plan.
- **Realtime**: Socket.IO with Redis adapter; hospital-scoped rooms; cross-tenant subscribe rejected; live `patient:created`/`activity:feed` events on REST mutations.
- **MCP**: initialize / tools/list (21 tools) / tools/call over streamable HTTP; confirmation-gated writes; per-tool audit rows.
- **Notifications**: BullMQ queue with 5-attempt exponential backoff; delivery rows track status honestly (`not-configured` when a provider is unset).
- **AI**: OpenAI streaming with tool calls; when `OPENAI_API_KEY` is absent the endpoint returns `AI_UNAVAILABLE` — it never fabricates answers.
- **Tests**: 27 API tests (node:test) + 12 Playwright e2e — all green. See [TESTING.md](TESTING.md).
- **Cloud kitchen ordering**: diet-type menus per hospital, server-side pricing (5% GST food, free delivery over ₹199), status state machine (PLACED→PREPARING→READY→SERVED, cancellable until READY), live `order:placed`/`order:status` websocket events. Kitchen menu and orders are tenant-scoped; every status change is audited.

## Provider setup (required for real OTP/AI traffic)

| Feature | Where | Setup |
| --- | --- | --- |
| Mobile OTP (India) | MSG91 | DLT-approved template with `{VAR_OTP}`; set `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID_MOBILE_LOGIN` |
| Email OTP / notifications | Resend | `RESEND_API_KEY` + verified sender in `RESEND_FROM_EMAIL` |
| Google login | Google Cloud Console | OAuth Web Client ID → `GOOGLE_CLIENT_ID`; web app posts the GSI ID token to `/auth/login/google` |
| AI assistant | OpenAI | `OPENAI_API_KEY` (+ optional `AI_MODEL`, default `gpt-4o-mini`) |
| File storage | Cloudinary/S3 | `CLOUDINARY_URL` (documents/reports) |

Each is optional: unset providers disable that channel with a startup `WARN` — the system stays honest about what it can and cannot do.

## Safety model (clinical + data)

- AI/MCP **never** approve clinical plans; `submit_diet_plan`/approvals require an authorized human, and the plan author cannot approve their own plan.
- Consequential writes (`register_patient`, `assign_doctor`, `submit_diet_plan`…) require explicit confirmation (`confirm: true` for MCP tools).
- PHI minimization: tools return only the fields each role needs; the AI layer receives tool outputs, never raw DB dumps.
- Audit trail on every consequential action (API, WS, MCP, AI) with actor, source, before/after.
- OTPs: 6-digit, SHA-256-at-rest, 5-minute TTL, 5 attempts, 60s resend cooldown, 3/hour/identifier rate limit. Never returned to clients, never logged.

Full details: [SECURITY.md](SECURITY.md) · Deployment: [DEPLOYMENT.md](DEPLOYMENT.md) · Tests: [TESTING.md](TESTING.md) · Architecture: [ARCHITECTURE.md](ARCHITECTURE.md)

## Honest limitations

1. **Not deployed to a cloud yet.** This sandbox has no external cloud credentials; deploying requires running [DEPLOYMENT.md](DEPLOYMENT.md) with real accounts. Nothing is "connected" until the provider confirms it.
2. **Web e2e uses the cached Chromium** in this environment; CI installs its own via Playwright.
3. **`apps/web` e2e + `apps/api` tests require running PG/Redis** (by design — they test real behavior).
