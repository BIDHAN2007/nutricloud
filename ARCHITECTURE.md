# NutriCloud — Architecture

## System map

```
  Web (Next.js 15 PWA)  [Vercel :3000 / app.yourdomain]
     │ REST + SSE        │ WebSocket (hospital rooms)
     ▼                   ▼
  API (NestJS 11) [Railway :4000 /api/v1]
    Guards: JWT -> RBAC -> Tenant isolation
    Modules: auth · patients · admissions · nutrition · diet-plans
             staff · billing · analytics · notifications
             webhooks · audit · health · ai
     │            │           │
     ▼            ▼           ▼
  PostgreSQL   Redis 7     OpenAI
  17 (Neon)   (Upstash)   (streaming + tools)
     │            │
     │      queues / WS rooms
     ▼            │
  MCP Server [Railway :4001]  (official SDK 1.32; 21 tools / 2 resources / 3 prompts)
     │  shares @nutricloud/mcp-tools + ACCESS_TOKEN_SECRET with the API
     │  same executeTool() policy gate as the AI agent
     │
  Providers: MSG91 (SMS OTP) · Resend (email) · Google OAuth · Cloudinary
```

## Tenancy model

Shared-schema, row-scoped: every tenant-owned table carries `hospitalId`.
Three enforcement layers, all derived from the **session** (never client input):

1. **Query layer** — services embed `hospitalId` in every `where`; creates derive it from the session.
2. **Guard layer** — `TenantGuard` resolves the addressed row's `hospitalId` from the DB (`TenantScopeResolver`) and rejects mismatches with `403 TENANT_VIOLATION`.
3. **Tool layer** — MCP/AI tools scope by `ctx.hospitalId` and re-check row ownership on writes (cross-tenant probes return `NOT_FOUND`, never data).

Defensive depth at the DB: FK constraints make cross-hospital references impossible (`admission.doctorId` must reference a user of the same hospital via service-level validation; `onDelete` rules prevent orphaned tenant rows).

## The shared tool layer (single policy gate)

`@nutricloud/mcp-tools` holds 21 `ToolDefinition`s. Both consumers call the same `executeTool()`:

```
executeTool(name, input, ctx, {confirmed})
  1. find tool            → 404-ish structured error if unknown
  2. roleHas(permission)  → FORBIDDEN
  3. requireConfirmation? → CONFIRMATION_REQUIRED (unless confirmed)
  4. zod safeParse        → VALIDATION with field paths
  5. handler (tenant-scoped Prisma call)
  6. audit every execution (success AND failure) to AuditLog
```

- **AI agent** converts the same zod schemas to OpenAI tool specs (`zod-to-openai.ts`), streams SSE (`token`/`tool`/`done`/`error`), and never auto-confirms.
- **MCP server** registers them via `registerTool()` with the input schema extended by `confirm: boolean` (stripped before `executeTool` re-validates with the original schema — defense in depth).
- MCP auth re-verifies **per message** (`requestInfo.headers`), so expired/revoked tokens fail mid-conversation.

## Realtime

Socket.IO on the API's HTTP server with the **Redis adapter** (horizontal scale). Handshake requires a valid JWT; rooms are `hospital:{id}` + `user:{id}`; room ids come from the verified token — a client asking for another hospital's room gets `TENANT_VIOLATION`. Emits: `patient:created/updated`, `admission:*`, `dietplan:submitted/approved/rejected`, `notification:new`, `activity:feed`, `dashboard:stats`.

## Notification engine

`NotificationsService.create()` → in-app row + WS push → preference check → BullMQ jobs (email/SMS) with 5-attempt exponential backoff. Delivery status rows record the truth (`DELIVERED`/`QUEUED`/`FAILED` + provider error) — unconfigured providers surface as `not-configured`, never as success.

## AI agent

`AiAgentService.streamConversation()`: safety preamble → role-scoped tools → conversation history (persisted in `AiConversation/AiMessage`) → OpenAI streaming with tool calls → tool results feed the model → final SSE `done`. When `OPENAI_API_KEY` is missing the stream emits `AI_UNAVAILABLE` and terminates — no fabricated answers.

## Envelope & errors

Every response is `{ success, data | error, meta? }` (`TransformInterceptor` + `AllExceptionsFilter`). Codes: `UNAUTHENTICATED`, `INVALID_CREDENTIALS`, `INVALID_OTP`, `OTP_EXPIRED`, `OTP_MAX_ATTEMPTS`, `RATE_LIMITED`, `FORBIDDEN`, `TENANT_VIOLATION`, `NOT_FOUND`, `VALIDATION`, `CONFLICT`, `ALLERGY_CONFLICT`, `CONFIRMATION_REQUIRED`, `INTERNAL`, `SERVICE_UNAVAILABLE`.

## Module boundaries (apps/api)

`infra` (Prisma/Redis/providers/tenant-scope) → `common` (guards, filters, interceptors, pipes, auth utils) → feature modules (auth, patients, admissions, nutrition, diet-plans, staff, billing, analytics, notifications, webhooks, audit, ai, health). Feature modules import `InfraModule`; cross-feature needs flow through exported services (e.g. diet-plans uses Notifications + Realtime + Audit).

## Build & runtime model

- Monorepo (npm workspaces). `packages/*` are ESM (`type: module`); `apps/api`/`apps/mcp` compile to CommonJS for Node server runtime; `apps/web` uses Next's bundler.
- Tests: Node 24 built-in test runner for the API (chosen after Jest failed on the ESM/CJS mix — see TESTING.md), Playwright for the web.
- Dev parity: `docker-compose.yml` mirrors production topology (PG 17 + Redis 7 + api + mcp + web) with the same env contract.
