# NutriCloud — Security & Privacy

## Authentication

| Aspect | Implementation |
| --- | --- |
| Login methods | Email+password (argon2id), email OTP (Resend), mobile OTP (MSG91), Google OAuth (ID-token verification via `google-auth-library`) |
| OTP storage | 6-digit, crypto-secure (`crypto.randomInt`), stored **only** as SHA-256; raw code never persisted, logged, or returned to clients |
| OTP limits | 5-minute TTL, 5 attempts per code, 60s resend cooldown, 3 requests/hour/identifier, single-use (`consumedAt`) |
| Password storage | argon2id only; 5 failed attempts → 15-minute lockout; plaintext never stored or logged |
| Sessions | Opaque 256-bit refresh tokens, stored **hashed** (SHA-256); rotation on every refresh; revocation per-session and logout-all; httpOnly+SameSite=Lax cookie scoped to the auth path; `secure` in production |
| Access tokens | HS256 JWT, 15 min TTL, claims carry userId/role/hospitalId/sessionId |
| Recovery | OTP over email; completing a reset revokes **all** sessions |
| Rules honored | Never accept a client-claimed "verified" state — the server re-verifies every code/token; nothing security-relevant is hardcoded |

## Authorization (RBAC + tenancy)

- Role → permission matrix in `@nutricloud/shared` (single source for API guards, AI tool gating, MCP tools).
- Guards: JWT → permissions (`@RequirePermissions`) → tenant (`@TenantScoped` resolves the row's `hospitalId` from the DB; mismatch → `403 TENANT_VIOLATION`).
- Every tenant-scoped query embeds `hospitalId` from the session — never from request bodies.
- The API never trusts client-supplied `hospitalId`, `role`, or `userId`.

## MCP & AI safety

- One `executeTool()` policy gate for both surfaces: permission check → tenant scope → zod validation → **explicit confirmation** for consequential writes → audit.
- MCP HTTP transport re-authenticates **per message** (long-lived sessions stay correct when tokens expire/revoke).
- `register_patient`, `assign_doctor`, `assign_dietitian`, `submit_diet_plan`, `update_patient_information` are confirmation-gated. `assign_doctor` etc. additionally verify the target row belongs to the caller's hospital.
- The AI layer receives tool outputs only — never raw table dumps. PHI minimization by construction.
- Clinical guardrails: the AI/MCP **cannot** approve diet plans (author-approval separation enforced server-side); all nutrition output is a draft pending human review; the safety preamble forbids diagnosis/prescription.
- API keys for programmatic MCP clients are stored as SHA-256 hashes with a visible prefix only.

## Data protection

- **In transit**: TLS terminated at the platform (Vercel/Railway); Upstash Redis with TLS (`rediss://`).
- **At rest**: Neon PostgreSQL encryption; secrets via provider env vaults — never in the repo (`.env.example` documents keys only).
- **Audit trail**: every consequential action lands in `AuditLog` (actor, role, source API/WS/MCP/AI, IP, before/after). Audit failures are logged loudly and never silently swallowed.
- **Retention/backups**: 14-day `pg_dump` rotation + provider PITR; restore drills documented in [DEPLOYMENT.md](DEPLOYMENT.md#1-database--neon-managed-postgresql).

## Input validation & OWASP posture

- All bodies/queries/params validated with zod (422-style structured `VALIDATION` errors); Prisma parameterization everywhere (no string-built SQL).
- `helmet` security headers; JSON body limit 1MB; strict CORS allow-list with credentials; `COOKIE_SECURE=true` in production.
- Rate limiting: fixed-window counters in Redis (`otp:rl:*`, resend cooldowns); login lockout; WebSocket handshake requires a valid JWT (rejects before any room join); cross-tenant room joins are impossible (room ids derive from the verified token, never client input).
- Webhook payloads are HMAC-SHA256 signed (`X-NC-Signature`), idempotent by `eventId`, with bounded retries; inbound webhooks verify signatures before processing.
- Error responses are standardized envelopes; internals never leak (500s log with a request id, return a generic message).

## Indian healthcare privacy alignment (DPDP Act 2020 orientation)

- Purpose limitation: tools request the minimum fields a role needs (e.g. search returns demographics, not full clinical history).
- Auditability: actor + action + before/after supports data-principal requests and breach investigation.
- Consent-sensitive channels (OTP) are provider-delivered with attempt caps; notification preferences are honored per user/channel/category.
- Data residency: deployment guide keeps Postgres/Redis in the Indian region where the provider offers it.
- Note: this is engineering alignment, not a legal opinion — hospitals should have their own DPDP compliance review.

## Verified, not claimed

Everything above is exercised by the test suites (see [TESTING.md](TESTING.md)) — cross-tenant probes, confirmation gates, unauthenticated rejection, tampered-token rejection, lockouts, and honest provider-failure behavior (`not-configured` delivery rows instead of fake success).
