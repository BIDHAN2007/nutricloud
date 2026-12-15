import { Body, Controller, Get, NotFoundException, Param, Post, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { randomBytes, createHash } from 'node:crypto';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { RequirePermissions } from '../../common/decorators/permissions.decorator.js';
import { PERMISSIONS } from '@nutricloud/shared';
import type { AuthenticatedRequest, RequestWithUser } from '../../common/decorators/current-user.decorator.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

const CreateApiKey = z.object({
  name: z.string().trim().min(1).max(60),
  expiresInDays: z.coerce.number().int().min(1).max(365).optional(),
}).strict();

/**
 * MCP API-key management (V2.4, audit M6). Hospital admins can issue scoped
 * programmatic keys for MCP clients; the RAW key is returned exactly once and
 * only its SHA-256 hash is stored. Revocation is immediate (the MCP auth
 * path checks revokedAt + owner isActive).
 */
@ApiBearerAuth()
@ApiTags('api-keys')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller({ path: 'api-keys', version: '1' })
export class ApiKeysController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.MCP_USE, PERMISSIONS.USER_READ)
  async list(@Request() req: RequestWithUser & { user: AuthenticatedRequest }) {
    const keys = await this.prisma.apiKey.findMany({
      where: { hospitalId: req.user.hospitalId! },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, name: true, keyPrefix: true, lastUsedAt: true, expiresAt: true, revokedAt: true, createdAt: true },
    });
    return keys;
  }

  @Post()
  @RequirePermissions(PERMISSIONS.MCP_USE, PERMISSIONS.USER_MANAGE)
  async create(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Body(new ZodValidationPipe(CreateApiKey)) body: z.infer<typeof CreateApiKey>
  ) {
    const raw = `nc_${randomBytes(24).toString('hex')}`; // shown once, never stored
    const keyHash = createHash('sha256').update(raw).digest('hex');
    const expiresAt = body.expiresInDays ? new Date(Date.now() + body.expiresInDays * 86_400_000) : null;
    const key = await this.prisma.apiKey.create({
      data: {
        hospitalId: req.user.hospitalId!,
        name: body.name,
        keyHash,
        keyPrefix: raw.slice(0, 8),
        createdByUserId: req.user.userId,
        expiresAt,
      },
      select: { id: true, name: true, keyPrefix: true, expiresAt: true, createdAt: true },
    });
    await this.audit.log({
      hospitalId: req.user.hospitalId, actorUserId: req.user.userId, action: 'apikey.create',
      entity: 'apiKey', entityId: key.id, source: 'API', after: { name: body.name, expiresAt },
    });
    return { ...key, apiKey: raw, note: 'Store this key now — it will not be shown again.' };
  }

  @Post(':id/revoke')
  @RequirePermissions(PERMISSIONS.MCP_USE, PERMISSIONS.USER_MANAGE)
  async revoke(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Param('id') id: string) {
    const key = await this.prisma.apiKey.findFirst({ where: { id, hospitalId: req.user.hospitalId! } });
    if (!key) throw new NotFoundException({ code: 'NOT_FOUND', message: 'API key not found' });
    if (!key.revokedAt) {
      await this.prisma.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
    }
    await this.audit.log({
      hospitalId: req.user.hospitalId, actorUserId: req.user.userId, action: 'apikey.revoke',
      entity: 'apiKey', entityId: id, source: 'API',
    });
    return { revoked: true };
  }
}
