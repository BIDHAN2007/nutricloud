/**
 * MCP authentication. Two modes:
 *  - HTTP transport: `Authorization: Bearer <access token>` (same JWT as the
 *    REST API; verified with the shared secret) or `X-API-Key`.
 *  - stdio: NUTRICLOUD_MCP_TOKEN env var (dev/local usage only).
 * Every tool call resolves a ToolContext (userId, hospitalId, role) — tools
 * never see a raw request.
 */
import { createHash } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { verifyAccessToken } from './tokens.js';
import type { ToolContext } from '@nutricloud/mcp-tools';

export type McpAuthResult =
  | { ok: true; ctx: ToolContext }
  | { ok: false; code: string; message: string };

const prisma = new PrismaClient();

/** Collision-free correlation id (audit finding M4: Date.now() collides). */
function randomId(): string {
  return createHash('sha256').update(`${Date.now()}-${Math.random()}-${process.pid}`).digest('hex').slice(0, 16);
}

export async function authenticateMcp(input: { bearer?: string; apiKey?: string; stdioToken?: string }): Promise<McpAuthResult> {
  const bearer = input.bearer?.startsWith('Bearer ') ? input.bearer.slice(7) : input.bearer;
  try {
    if (bearer) {
      const v = verifyAccessToken(bearer);
      if (!v.hospitalId && v.role !== 'SUPER_ADMIN') {
        return { ok: false, code: 'FORBIDDEN', message: 'Identity has no hospital scope; onboard first via the web app' };
      }
      return { ok: true, ctx: { userId: v.userId, hospitalId: v.hospitalId, role: v.role, source: 'MCP', permissions: [], correlationId: `mcp-${randomId()}` } };
    }
    if (input.apiKey) {
      const hash = createHash('sha256').update(input.apiKey).digest('hex');
      const key = await prisma.apiKey.findFirst({ where: { keyHash: hash, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } });
      if (!key) return { ok: false, code: 'UNAUTHENTICATED', message: 'Invalid API key' };
      const owner = await prisma.user.findFirst({ where: { id: key.createdByUserId } });
      // V2.4 (audit A7): deactivated staff must lose MCP access immediately —
      // check isActive explicitly, and fail with a distinct reason.
      if (!owner || !owner.isActive) return { ok: false, code: 'UNAUTHENTICATED', message: 'API key owner inactive' };
      await prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
      return { ok: true, ctx: { userId: owner.id, hospitalId: key.hospitalId, role: owner.role, source: 'MCP', permissions: [], correlationId: `mcp-${randomId()}` } };
    }
    if (input.stdioToken && process.env.MCP_ALLOW_STDIO_TOKEN === 'true') {
      const v = verifyAccessToken(input.stdioToken);
      return { ok: true, ctx: { userId: v.userId, hospitalId: v.hospitalId, role: v.role, source: 'MCP', permissions: [] } };
    }
    return { ok: false, code: 'UNAUTHENTICATED', message: 'Provide Authorization: Bearer or X-API-Key' };
  } catch (e) {
    return { ok: false, code: 'UNAUTHENTICATED', message: 'Token verification failed' };
  }
}
