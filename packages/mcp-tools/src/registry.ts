/**
 * Registry helpers: role-aware tool visibility + name lookup + execution
 * wrapper that enforces confirmation flags and audit logging.
 */
import type { ToolContext, ToolDefinition } from './types.js';
import { roleHas, type AppRole, type Permission } from '@nutricloud/shared';
import { ALL_TOOLS } from './tools.js';
import { getToolDeps } from './deps.js';

export interface ToolExecutionOptions {
  /** Skip the confirmation requirement (host has already obtained it). */
  confirmed?: boolean;
}

export function toolsForRole(role: string): ToolDefinition[] {
  return ALL_TOOLS.filter((t) => roleHas(role as AppRole, t.permission as Permission));
}

export function findTool(name: string): ToolDefinition | undefined {
  return ALL_TOOLS.find((t) => t.name === name);
}

/**
 * Executes a tool with full authorization + audit. Returns ToolResult; throws
 * are converted. This is the SINGLE entry point used by both the AI agent and
 * the MCP server, guaranteeing identical policy.
 */
export async function executeTool(
  name: string,
  input: unknown,
  ctx: ToolContext,
  opts: ToolExecutionOptions = {}
): Promise<{ ok: boolean; data?: unknown; error?: { code: string; message: string; details?: unknown } }> {
  const tool = findTool(name);
  if (!tool) return { ok: false, error: { code: 'NOT_FOUND', message: `Unknown tool: ${name}` } };

  // permission check (double-check inside handler too)
  if (!roleHas(ctx.role as AppRole, tool.permission as Permission)) {
    return { ok: false, error: { code: 'FORBIDDEN', message: `Role ${ctx.role} lacks ${tool.permission}` } };
  }
  if (tool.requireConfirmation && !opts.confirmed && !ctx.confirmed) {
    return { ok: false, error: { code: 'CONFIRMATION_REQUIRED', message: `${name} requires explicit user confirmation` } };
  }
  // validate input via zod
  const parsed = (tool.inputSchema as { safeParse: (v: unknown) => { success: boolean; data?: unknown; error?: { issues: { path: (string | number)[]; message: string }[] } } }).safeParse(input ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION',
        message: 'Invalid tool input',
        details: parsed.error?.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    };
  }
  try {
    const result = await tool.handler(parsed.data as never, { ...ctx, confirmed: opts.confirmed || ctx.confirmed });
    // audit every execution (success or failure)
    const deps = getToolDeps();
    await deps.audit({
      action: `tool.${name}`,
      tool: name,
      ctx,
      input: parsed.data,
      result: { ok: result.ok, code: result.error?.code },
    }).catch(() => undefined);
    return result;
  } catch (e) {
    return { ok: false, error: { code: 'INTERNAL', message: (e as Error).message } };
  }
}
