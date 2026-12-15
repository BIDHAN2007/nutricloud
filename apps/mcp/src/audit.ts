/** MCP audit writer: every tool call lands in the same AuditLog table as the API. */
import { PrismaClient } from '@prisma/client';
import type { ToolContext } from '@nutricloud/mcp-tools';

export async function mcpAudit(entry: { action: string; tool: string; ctx: ToolContext; input?: unknown; result?: unknown }): Promise<void> {
  const prisma = new PrismaClient();
  try {
    await prisma.auditLog.create({
      data: {
        hospitalId: entry.ctx.hospitalId ?? null,
        actorUserId: entry.ctx.userId,
        actorRole: entry.ctx.role,
        action: entry.action,
        entity: 'mcp_tool',
        source: 'MCP',
        metadata: { tool: entry.tool, input: entry.input ?? null, result: entry.result ?? null } as never,
      },
    });
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
