/**
 * Tool context: who is calling, from where (API-AI, MCP), with which hospital
 * scope. Tools receive ONLY this — never raw request objects.
 */
export interface ToolContext {
  userId: string;
  hospitalId: string | null;
  role: string;
  source: 'AI' | 'MCP';
  permissions: string[];
  /** For audit logging of tool executions. */
  correlationId?: string;
  /** Explicit user confirmation flag for consequential writes (MCP requires it). */
  confirmed?: boolean;
}

export interface ToolResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string; details?: unknown };
}

/**
 * Tool registry entry. `requireConfirmation` marks consequential writes that
 * need explicit human confirmation before execution (MCP: elicitation or
 * client-side confirm UI; AI: structured confirm-then-call).
 */
export interface ToolDefinition<In = unknown, Out = unknown> {
  name: string;
  description: string;
  /** zod schema, used by both MCP (JSON Schema conversion) and AI (OpenAPI conversion). */
  inputSchema: unknown; // ZodTypeAny
  permission: string;
  roles?: string[];
  requireConfirmation?: boolean;
  handler: (input: In, ctx: ToolContext) => Promise<ToolResult<Out>>;
}

/** Runtime dependencies shared by tool handlers (set by the host app). */
export interface ToolDeps {
  prisma: import('@nutricloud/database/client').PrismaClient;
  audit: (entry: { action: string; tool: string; ctx: ToolContext; input?: unknown; result?: unknown }) => Promise<void>;
}
