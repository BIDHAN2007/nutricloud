# NutriCloud V2.4 Production Go-Live Checklist

## 1. Environment (BLOCKING — set before boot)

- [ ] `NODE_ENV=production`
- [ ] `ACCESS_TOKEN_SECRET` — 32+ random bytes (`openssl rand -hex 32`). Boot now refuses the dev default.
- [ ] `WEBHOOK_ENCRYPTION_KEY` — `openssl rand -hex 32` (encrypts webhook secrets AES-256-GCM). Not set = dev fallback key (fine for staging only).
- [ ] `COOKIE_SECURE=true` (default in production now) + HTTPS terminated upstream (Railway/Vercel).
- [ ] `DATABASE_URL` (Neon), `REDIS_URL` (Upstash) — app refuses to boot without them.
- [ ] `CORS_ORIGINS=https://your-web-domain` only.
- [ ] Providers as available: `RESEND_API_KEY`, `MSG91_AUTH_KEY`+`MSG91_TEMPLATE_ID_MOBILE_LOGIN`, `GOOGLE_CLIENT_ID`, `OPENAI_API_KEY`. Absent provider ⇒ that channel reports SERVICE_UNAVAILABLE honestly (never faked).
- [ ] Optional: `THROTTLE_LIMIT`/`THROTTLE_TTL_MS`, `ENABLE_SWAGGER=true` (only if you accept public docs).

## 2. Database

- [ ] `npx prisma migrate deploy` (schema packages/database/prisma) — V2.4.1 adds `20261213190000_add_ordering_tables` (restores ordering tables missing from the init migration; fresh installs NEED it). On an existing V2.3 DB that already has the tables, mark it applied: `npx prisma migrate resolve --applied 20261213190000_add_ordering_tables` — no data touched.
- [ ] Seed (first install, staging/demo only): `npm run db:seed` (packages/database) — demo hospitals, staff, kitchen (18 dishes/hospital + 4 sample orders).
- [ ] Bootstrap first production login: `node scripts/bootstrap-prod.mjs <email> <password> --name ... --code ...` (creates first hospital + SUPER_ADMIN; see DEPLOYMENT.md §1.5).
- [ ] Backup before first deploy: `pg_dump` / Neon branch. Restore drill executed at least once.

## 3. Deploy targets (per DEPLOYMENT.md)

- [ ] Web → Vercel (env: `NEXT_PUBLIC_API_BASE`), API → Railway (Dockerfile.api), MCP → Railway (Dockerfile.mcp), workers same image as API.
- [ ] `/api/v1/health/live` + `/api/v1/health/ready` green (readiness checks DB + Redis).
- [ ] Graceful shutdown verified (SIGTERM drains).

## 4. Post-deploy security verification

- [ ] Login rate limit: 21 rapid logins → expect 429 RATE_LIMITED (throttler).
- [ ] Logout: immediately after `/auth/logout`, an old access token gets 401 (revocation registry) — V2.4 check.
- [ ] Webhooks: create with `http://` or `https://10.x/…` rejected; list never shows secrets.
- [ ] `GET /api/v1/webhooks` as NURSE → 403 (RBAC).
- [ ] AI history shows redacted names/mobiles in DB.
- [ ] Cross-hospital IDOR spot check: patient id from hospital A queried by hospital B token → 404 (TenantGuard).
- [ ] Swagger NOT reachable in production unless ENABLE_SWAGGER set.

## 5. Operations

- [ ] Sentry DSNs configured (api + web), structured logs shipped.
- [ ] Webhook delivery monitor: `WebhookDelivery.status=FAILED` after 6 attempts → alert.
- [ ] On-call rotation for 429/5xx spikes; Upstash/Railway budget alerts.
- [ ] `.env` files NEVER committed (secrets policy; verified: no production secrets in repo/ZIP).

## Compliance note

Do not claim DPDP/HIPAA certification without an independent audit; the platform is engineered for it (tenancy isolation, audit trail, PHI minimization), certification requires external verification.
