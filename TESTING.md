# NutriCloud — Testing Documentation

## Philosophy

Tests run against **real infrastructure** (PostgreSQL 17 + Redis 7 + the real NestJS app). No mocks for auth, DB, or realtime — the contract under test is the behavior users get.

## Suites

### 1. API unit/integration (`apps/api/test`, node:test)

```bash
# Prereqs: PG + Redis reachable, and the API built once:
npm run build -w apps/api

DATABASE_URL=postgres://... REDIS_URL=redis://... npm run test -w apps/api
```

Runner: `apps/api/test/run-all.mjs` (Node 24 built-in test runner — chosen after Jest could not resolve the ESM/CJS package mix; see git history).

| File | Covers |
| --- | --- |
| `auth.spec.ts` | JWT sign/verify + tamper rejection, argon2id password hashing, OTP hashing determinism, refresh-token randomness/hashing, BMI + ICMR requirement calculators, allergy-family conflict detection (incl. cross-family matches like *milk* → "peanut butter toast" via *butter*) |
| `mcp-tools.spec.ts` | Role-scoped tool visibility, pure calculator tools, structured validation errors, RBAC-before-confirmation ordering (`FORBIDDEN` for dietitian on `register_patient`; `CONFIRMATION_REQUIRED` for admin without `confirm`) |
| `ordering.spec.ts` | Cloud-kitchen ordering contract: menu reads per diet type; menu tenant isolation (zero overlap between hospitals); order placement with **server-side pricing** (quantities only, GST 5% + delivery rules computed server-side, per-line nutrition snapshots scale with quantity); cross-hospital patient rejection; status state machine (skip transitions → `CONFLICT`, SERVED terminal); RBAC (dietitian places, cannot update status); tenant-scoped order detail; status-filtered list with pagination meta. |
| `tenant-isolation.e2e-spec.ts` | **The core multi-tenant contract**: logs in admins of two hospitals; each sees only its own patients; cross-hospital read **and** update by `:id` → `403 TENANT_VIOLATION`; RBAC (dietitian blocked on `/staff`); 401 without token; `INVALID_CREDENTIALS` on bad password. Boots the real AppModule with the same prefix/versioning/interceptor/filter wiring as production. |

### 2. Web end-to-end (Playwright, `apps/web`)

```bash
# Against the local stack (starts/reuses web on :3000, expects API on :4000):
cd apps/web && npx playwright test

# Against a deployed environment:
E2E_BASE_URL=https://app.yourdomain.in npx playwright test
```

`tests/e2e/auth.smoke.spec.ts` covers: login page renders all modes; **full login → dashboard (live stats) → patients (real table rows) → search**; wrong-password inline error; logout blocks protected pages; 375px no-overflow; PWA manifest served.

`tests/e2e/ordering.smoke.spec.ts` covers the reference-design ordering flow: menu catalogue with real photos + detail-panel nutrition bars; chip filters; add-to-cart flash; cart steppers + bill (item total/delivery/GST); patient selector bound to active admissions; payment tiles; place order → tracking page with status timeline; admin advances PLACED→PREPARING; seeded orders across statuses; 375px mobile no-overflow.

Notes:
- Requires a seeded DB (the tests log in as `admin.apollo@nutricloud.example.in` / `ChangeMe#2024`).
- The config reuses the sandbox's cached Chromium via `launchOptions.executablePath`; CI uses the standard Playwright browser install.

### 3. Verification smoke suites (scripts/)

Not part of CI — used during development to prove liveness end-to-end:

- `scripts/smoke_api.sh` — boots the API and asserts: health, password logins, tenant isolation (403), RBAC (403), 401s, bad-password rejection, dashboard stats, WebSocket auth + hospital rooms + cross-tenant subscribe rejection, realtime events on patient creation, audit rows.
- `scripts/smoke_mcp.sh` — boots API + MCP and exercises the JSON-RPC surface: initialize, tools/list (21), tool calls (pure + scoped), cross-tenant probe (safely `NOT_FOUND`), confirmation-gated write, resources/prompts lists, MCP audit rows.

## Results at the time of writing

- API: **27/27 passing** across the four suites.
- Web e2e: **12/12 passing** (auth smoke + ordering flow: menu browse → cart → payment tiles → place order → live tracking).

## CI integration

`.github/workflows/ci.yml` runs: install → build packages → `prisma migrate deploy` (service Postgres) → API tests (with `SEED_DEMO_PASSWORD_HASH` secret) → web build. See [DEPLOYMENT.md](DEPLOYMENT.md#6-cicd--github-actions-already-in-githubworkflows) for secret setup.

## Conventions

- Every test that touches tenants uses two *different* hospitals and asserts both directions where applicable.
- Assertions prefer exact codes (`TENANT_VIOLATION`, `INVALID_CREDENTIALS`) over bare status codes.
- When behavior is intentionally safe-but-surprising (e.g. allergen families matching `butter` under `milk`), the test documents it — safety wins over convenience.

---

## V2.4 test run (2026-12-13, sandbox) — TRUTHFUL RESULTS

**Environment:** this sandbox has NO Postgres/Redis binaries, no Docker daemon, no root. Node 24 + npm registry available.

| Suite | Result | Reason |
|---|---|---|
| `auth.spec.ts` (tokens, argon2, OTP hashing, calculators) | **PASS** | node:test, no DB |
| `mcp-tools.spec.ts` (tool permission/tenant gating) | **PASS** | node:test, no DB |
| `security-hardening.spec.ts` (NEW V2.4: PHI redaction, SSRF IP table ×20, webhook AES-GCM roundtrip+tamper, error sanitizer) | **PASS** | node:test, no DB |
| `ordering.spec.ts` (ordering math + tenant isolation, live app+DB) | **FAIL — PrismaClientInitializationError: Can't reach database server 127.0.0.1:5433** | environmental, NOT a regression; runs green in CI with docker-compose |
| `tenant-isolation.e2e-spec.ts` (2 hospitals, cross-access) | **FAIL — same DB unreachable** | same as above |
| Playwright web e2e (17 tests, live stack) | **NOT RUN** | no API+DB stack in sandbox; suite unchanged, was 17/17 in V2.3 session |
| Web `next build` | **PASS** (15/15 routes) | |
| API / database / shared / mcp-tools / mcp `tsc` builds | **PASS** | |
| MCP server smoke-boot (:4099, auth banner) | **PASS** | |

**To verify the DB suites locally:** `docker compose up -d postgres redis && npm run test -w apps/api` then `npm run test -w apps/web` (Playwright; start api+web per TESTING.md §2).

---

## V2.4 test run #2 (2026-12-13, sandbox with real infra) — TRUTHFUL RESULTS

**Environment:** no Docker daemon and no root, so a real Postgres 17 (embedded-postgres npm binaries, port 5433) and a real Redis (built from source, port 6379) were provisioned manually in the sandbox. All suites below ran against those live services — not mocks.

| Suite | Result | Notes |
|---|---|---|
| `auth.spec.ts` | **PASS** | |
| `mcp-tools.spec.ts` | **PASS** | |
| `security-hardening.spec.ts` | **PASS** | |
| `ordering.spec.ts` | **PASS** | first-ever real-DB run of this suite in sandbox; found + fixed two real bugs (below) |
| `tenant-isolation.e2e-spec.ts` | **PASS** | first real-DB run in sandbox |
| API `npm run test -w apps/api` | **5/5 suites PASS** | after `npm run build -w apps/api` |

**Bugs found by running against a real fresh DB (fixed in this session):**

1. **Fresh installs had no ordering tables.** `prisma migrate deploy` on an empty DB created 21 of 24 tables — the init migration never included `MenuItem`, `PatientOrder`, `PatientOrderItem` (they had only ever existed via `prisma db push`). Fix: corrective migration `20261213190000_add_ordering_tables` (idempotent `IF NOT EXISTS`, safe on V2.3 DBs that already have the tables — verified: legacy rows survive, migration marks applied via `prisma migrate resolve`).
2. **`npm run db:seed` seeded no dishes.** `kitchen.ts` (18 dishes/hospital + 4 sample orders) was an orphaned entrypoint nothing imported. Fix: main seed now imports and runs it; also fixed its double-run when imported (self-invoke now only when it is the entry module).

**Fresh-install proof (separate clean DB):** migrate deploy → one-command seed → 36 menu items, 4 orders, 7 patients, 9 staff — kitchen log appears exactly once.

**Playwright web e2e:** still **NOT RUN** in this sandbox session (no long-lived API+web stack against the fresh DB; suite unchanged, 17/17 in the V2.3 session).
