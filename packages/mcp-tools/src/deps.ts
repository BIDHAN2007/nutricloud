/**
 * Runtime dependency injection for tool handlers. The host app (API AI module
 * or MCP server) sets the Prisma client + audit writer at bootstrap.
 */
import type { ToolDeps } from './types.js';

export type { ToolDeps };

let deps: ToolDeps | null = null;

export function setToolDeps(d: ToolDeps): void {
  deps = d;
}

export function getToolDeps(): ToolDeps {
  if (!deps) {
    throw new Error('Tool deps not initialized — call setToolDeps() at bootstrap');
  }
  return deps;
}
