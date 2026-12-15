# NutriCloud — Deployment Guide

Target architecture: **Vercel (web) · Railway (API + MCP) · Neon PostgreSQL · Upstash Redis**. Alternatives in each section. Everything below assumes you have accounts on the four providers and a domain.

## 0. Prerequisites

- Node 24, PostgreSQL 17 client, a git remote (GitHub).
- The four provider accounts + a DNS domain you control.

## 1. Database — Neon (managed PostgreSQL)

1. Create a project (e.g. `nutricloud-prod`); pick the region closest to your users (for India: Mumbai `ap-south1` where available).
2. Copy the **pooled** connection string into `DATABASE_URL` and the direct one into `DIRECT_URL` (migrations must use the direct string).
3. Run migrations from your machine or CI:
   ```bash
   cd packages/database
   DIRECT_URL='postgres://... neon ...' \
   DATABASE_URL='postgres://... neon ...' \
   npx prisma migrate deploy
   ```
4. Seed once (only staging/demos — never production with real staff):
   ```bash
   HASH=$(npx tsx src/seed/hash-password.ts '<strong-demo-password>')
   SEED_DEMO_PASSWORD_HASH="$HASH" npx tsx src/seed/main.ts
   ```
   The full seed now includes the kitchen (18 dishes per hospital + 4 sample orders).
   > Migration note: migration `20261213190000_add_ordering_tables` restores the ordering tables missing from the init migration. Idempotent — safe on V2.3 databases that already have them; on such DBs mark it applied once: `npx prisma migrate resolve --applied 20261213190000_add_ordering_tables`.
5. **First production login (bootstrap)** — a fresh production DB has no users. Create the first hospital + SUPER_ADMIN:
   ```bash
   DATABASE_URL='postgres://... neon ...' node scripts/bootstrap-prod.mjs you@hospital.in '<strong-password>' \
     --name "Your Hospital" --code YOUR-CODE \
     --city City --state State --postal 440010 \
     --contact-email ops@yourdomain.in --contact-phone +919812345678
   ```
   Idempotent (safe to re-run); password is argon2id-hashed before it touches the DB. This is the one-time keyhole — everything after (staff, patients) is created through the app.
6. **Backups**: Neon PITR is on by default; additionally schedule [infra/backup.sh](infra/backup.sh) (`pg_dump` custom format, 14-day retention) from any always-on machine or a Neon branch-based policy. Verify restores quarterly.

## 2. Cache & queues — Upstash (managed Redis)

1. Create a Redis database (same region as Postgres).
2. Copy the URL into `REDIS_URL` (format `rediss://...` — TLS is required in production).
3. Used by: Socket.IO redis-adapter (horizontal WS), BullMQ (notifications + retries), rate limiting (`otp:rl:*`, cooldowns).

## 3. API + MCP — Railway

1. New project → connect the GitHub repo.
2. Two services from the monorepo:
   - `nutricloud-api`: root directory `.`, dockerfile `docker/Dockerfile.api`, port 4000.
   - `nutricloud-mcp`: dockerfile `docker/Dockerfile.mcp`, port 4001.
3. Environment (per service, and on the shared project):
   `DATABASE_URL`, `REDIS_URL`, `ACCESS_TOKEN_SECRET` (32+ random chars, `openssl rand -hex 32`),
   `JWT_ISSUER`, `REFRESH_TOKEN_TTL_SEC`, `OTP_*`, `SESSION_COOKIE_NAME`, `COOKIE_SECURE=true`,
   provider keys (MSG91/Resend/Google/OpenAI) as available,
   `WEB_ORIGIN=https://app.yourdomain.in`, `CORS_ORIGINS=https://app.yourdomain.in`.
4. MCP specifics: `MCP_TRANSPORT=http`, `MCP_HTTP_PORT=4001`; the MCP service shares `ACCESS_TOKEN_SECRET` with the API so web JWTs work on both.
5. Health checks: Railway should use `GET /api/v1/health/ready` (checks DB round-trip + Redis ping, returns `ready|degraded`).
6. Scale: API min 2 instances (WS needs the Redis adapter — already wired). MCP is stateless — scale freely.

## 4. Web — Vercel

1. Import the repo; set **Root Directory** to `apps/web`.
2. Env vars: `NEXT_PUBLIC_API_URL=https://api.yourdomain.in/api/v1`, `NEXT_PUBLIC_WS_URL=https://api.yourdomain.in` (build-time), plus `API_PROXY_URL` if you use the rewrite proxy.
3. Build command `npm run build`; output is detected automatically.
4. Add the domain (`app.yourdomain.in`); Vercel provisions TLS.

## 5. DNS & TLS

| Record | Value |
| --- | --- |
| `app.yourdomain.in` CNAME | `cname.vercel-dns.com` |
| `api.yourdomain.in` CNAME | Railway service domain |
| `mcp.yourdomain.in` CNAME | Railway MCP service domain |

TLS is automatic on all three providers. Force `COOKIE_SECURE=true`.

## 6. CI/CD — GitHub Actions (already in `.github/workflows`)

- `ci.yml`: on push/PR — install, build all packages, `prisma migrate deploy` against a service Postgres, run API tests (needs `SEED_DEMO_PASSWORD_HASH` secret), build the web app.
- `deploy.yml`: on tag `v*` or manual dispatch — verifies the Railway health endpoint and deploys web via Vercel CLI with environment-scoped vars.
- Add `VERCEL_TOKEN`, `VERCEL_SCOPE`, `RAILWAY_HEALTH_URL`, `SEED_DEMO_PASSWORD_HASH` as repo secrets.

## 7. Local / self-host alternative

```bash
docker compose up -d          # postgres:17 + redis:7 + api + mcp + web
```

The compose file is a faithful local twin of the production topology (same env contract). Suitable for pilots; for production prefer the managed services above.

## 8. Staging vs production

- Duplicate every provider resource with a `-staging` suffix (Neon branch, Upstash DB, Railway envs, Vercel preview).
- `deploy.yml` dispatches on `environment: staging|production` with separately scoped vars.
- Never reuse `ACCESS_TOKEN_SECRET` between environments.

## 9. Go-live checklist

- [ ] `GET /api/v1/health/ready` → `"status":"ready"` from both Railway services
- [ ] Real OTP received on a phone (MSG91) and an inbox (Resend)
- [ ] Google login completes on the production domain
- [ ] AI assistant answers with tool calls (OpenAI key live)
- [ ] Web e2e (`playwright`) green against the production URL (`E2E_BASE_URL=https://app.yourdomain.in`)
- [ ] First nightly `pg_dump` landed in the backup bucket
- [ ] Audit trail rows appearing (check `/api/v1/analytics` or the AuditLog table)
- [ ] Provider consoles show successful delivery logs — only then consider the service *deployed*

Per the project rules: **do not claim a service is deployed until its provider confirms success** (health check green, console logs show traffic, OTPs actually arrive).
