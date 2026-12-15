/**
 * NutriCloud MCP server — official Model Context Protocol SDK (v1.32).
 * Transports: streamable HTTP (default, :4001/mcp) or stdio (MCP_TRANSPORT=stdio).
 *
 * HTTP mode uses the SDK's documented STATELESS pattern: one fresh
 * (McpServer, StreamableHTTPServerTransport) pair per POST, disposed on
 * response close. No session ids are issued; clients POST each message with
 * their credentials. This is correct for NutriCloud because:
 *  - authentication is per MESSAGE (bearer JWT or X-API-Key read from
 *    requestInfo.headers), so token expiry/revocation applies mid-conversation;
 *  - the server keeps no per-session state (no subscriptions).
 * stdio mode authenticates once from NUTRICLOUD_MCP_TOKEN (dev only).
 */
import express, { type Request, type Response, type NextFunction } from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { setToolDeps, executeTool, ALL_TOOLS, type ToolContext, type ToolDefinition } from '@nutricloud/mcp-tools';
import { PrismaClient } from '@prisma/client';
import { authenticateMcp } from './auth.js';
import { mcpAudit } from './audit.js';
import { FOOD_DATABASE, ALLERGY_FAMILIES } from '@nutricloud/shared';

const prisma = new PrismaClient();

// Tool deps for the shared tool layer (same policy gate as the AI agent).
setToolDeps({
  prisma,
  audit: mcpAudit,
});

/** stdio context fallback (dev only). */
let stdioCtx: ToolContext | undefined;

/** Resolves the ToolContext for one message from its HTTP headers (or stdio env). */
async function contextFor(extra: { requestInfo?: { headers?: Record<string, string | string[] | undefined> } }): Promise<ToolContext | null> {
  const headers = extra.requestInfo?.headers ?? {};
  const bearer = headers.authorization;
  const apiKey = headers['x-api-key'];
  if (!bearer && !apiKey) return stdioCtx ?? null;
  const auth = await authenticateMcp({
    bearer: typeof bearer === 'string' ? bearer : undefined,
    apiKey: typeof apiKey === 'string' ? apiKey : undefined,
  });
  return auth.ok ? auth.ctx : null;
}

function buildServer(): McpServer {
  const server = new McpServer(
    { name: 'nutricloud', version: '2.0.0' },
    { capabilities: { resources: {}, prompts: {}, tools: {} } }
  );

  // ---- Tools: every registered tool funnels through executeTool() ----
  // inputSchema is a zod v3 object; we extend it with the optional `confirm`
  // flag (stripped before executeTool re-validates with the original schema).
  for (const tool of ALL_TOOLS as ToolDefinition[]) {
    const base = tool.inputSchema as unknown as z.ZodObject<z.ZodRawShape>;
    const withConfirm = (typeof base.extend === 'function' ? base.extend({ confirm: z.boolean().optional() }) : base) as {
      _def: { shape: () => Record<string, unknown> | Record<string, unknown> };
    };
    const shapeFn = withConfirm._def.shape;
    const shape = (typeof shapeFn === 'function' ? shapeFn.call(withConfirm) : shapeFn) as Record<string, unknown>;
    // Typing: the SDK's registerTool infers from the schema generic; we build
    // the schema dynamically so we declare the handler shape explicitly.
    const handler = async (args: Record<string, unknown>, extra: { requestInfo?: { headers?: Record<string, string | string[] | undefined> } }): Promise<{ content: { type: 'text'; text: string }[]; isError?: boolean }> => {
      const ctx = await contextFor(extra);
      if (!ctx) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ ok: false, error: { code: 'UNAUTHENTICATED', message: 'No valid credentials on this MCP message' } }) }],
          isError: true,
        };
      }
      const { confirm, ...input } = (args ?? {}) as { confirm?: boolean };
      const result = await executeTool(tool.name, input, ctx, { confirmed: Boolean(confirm) });
      return {
        content: [{ type: 'text', text: JSON.stringify(result) }],
        isError: !result.ok,
      };
    };
    server.registerTool(
      tool.name,
      {
        description: `${tool.description}${tool.requireConfirmation ? ' Pass "confirm": true after explicit user approval.' : ''}`,
        inputSchema: shape as never,
      },
      handler as never
    );
  }

  // ---- Resources (read-only reference data; no PHI) ----
  server.resource(
    'food-database',
    'nutricloud://food-database',
    { description: 'Indian food composition table (per-100g values) used for meal planning' },
    async () => ({ contents: [{ uri: 'nutricloud://food-database', mimeType: 'application/json', text: JSON.stringify({ foods: FOOD_DATABASE }) }] })
  );
  server.resource(
    'allergy-families',
    'nutricloud://allergy-families',
    { description: 'Allergen keyword families used by the safety checker' },
    async () => ({ contents: [{ uri: 'nutricloud://allergy-families', mimeType: 'application/json', text: JSON.stringify(ALLERGY_FAMILIES) }] })
  );

  // ---- Prompts ----
  // (Registered through a widened server view: the SDK's registerPrompt<Args>
  // generic recursing over zod schemas trips TS2589 at this call site. The
  // runtime behavior is identical; the widened type keeps the build honest.)
  const prompts = server as unknown as {
    registerPrompt(name: string, config: { title?: string; description?: string; argsSchema?: object }, cb: (args: Record<string, unknown>) => unknown): unknown;
  };
  prompts.registerPrompt('diet-plan-review', {
    description: 'Review a diet plan for allergy conflicts and macro targets',
    argsSchema: { patientId: z.string().uuid(), dietPlanId: z.string().uuid() },
  }, async (args: Record<string, unknown>): Promise<{ messages: { role: 'user'; content: { type: 'text'; text: string } }[] }> => ({
    messages: [{ role: 'user', content: { type: 'text', text: `Review diet plan ${args.dietPlanId} for patient ${args.patientId}: (1) fetch the plan and latest assessment via tools, (2) check every meal item against documented allergies, (3) summarize macro targets vs meals, (4) list concerns for the treating physician. Do NOT approve — approval is a human action.` } }],
  }));

  prompts.registerPrompt('hospital-daily-report', {
    description: "Today's operational report for the administrator",
  }, async (): Promise<{ messages: { role: 'user'; content: { type: 'text'; text: string } }[] }> => ({
    messages: [{ role: 'user', content: { type: 'text', text: 'Generate today\'s operational report: fetch hospital statistics and pending approvals via tools, then produce a concise summary for the hospital administrator with figures.' } }],
  }));

  prompts.registerPrompt('nutrition-assessment-help', {
    description: 'Draft a nutrition assessment workup',
    argsSchema: { patientId: z.string().uuid() },
  }, async (args: Record<string, unknown>): Promise<{ messages: { role: 'user'; content: { type: 'text'; text: string } }[] }> => ({
    messages: [{ role: 'user', content: { type: 'text', text: `Prepare a nutrition assessment workup for patient ${args.patientId}: fetch the profile, compute requirements via the calculator tool for the documented condition, and propose (as DRAFT ONLY) macro splits. Flag any allergy risks.` } }],
  }));

  return server;
}

async function main() {
  const transport = process.env.MCP_TRANSPORT ?? 'http';
  if (transport === 'stdio') {
    if (process.env.NUTRICLOUD_MCP_TOKEN) {
      const auth = await authenticateMcp({ stdioToken: process.env.NUTRICLOUD_MCP_TOKEN });
      if (!auth.ok) { console.error('MCP stdio auth failed:', auth.message); process.exit(1); }
      stdioCtx = auth.ctx;
    }
    const server = buildServer();
    await server.connect(new StdioServerTransport());
    console.error('NutriCloud MCP server (stdio) ready');
    return;
  }

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // HTTP-layer auth: fail fast with proper status codes. (Per-message auth in
  // the tool handler remains the enforcement point for MCP clients that
  // connect once and send many messages.)
  app.use('/mcp', async (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'GET' && req.path === '/health') { res.json({ ok: true, uptime: process.uptime() }); return; }
    const auth = await authenticateMcp({ bearer: req.headers.authorization, apiKey: (req.headers['x-api-key'] as string | undefined) });
    if (!auth.ok) { res.status(auth.code === 'UNAUTHENTICATED' ? 401 : 403).json({ error: auth }); return; }
    next();
  });

  // Stateless POST: fresh server + transport per message (documented pattern).
  app.post('/mcp', async (req: Request, res: Response) => {
    const server = buildServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      void transport.close().catch(() => undefined);
      void server.close().catch(() => undefined);
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  app.get('/mcp', (_req: Request, res: Response) => {
    res.status(405).json({ error: { code: 'UNSUPPORTED', message: 'Use POST; server->client streaming is not enabled.' } });
  });

  const port = Number(process.env.MCP_HTTP_PORT ?? 4001);
  app.listen(port, '0.0.0.0', () => console.log(`NutriCloud MCP server (HTTP, stateless) on :${port}/mcp — auth: Bearer JWT or X-API-Key`));
}

main().catch((e) => { console.error('MCP fatal:', e); process.exit(1); });
