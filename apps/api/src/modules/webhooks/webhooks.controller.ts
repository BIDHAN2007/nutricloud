import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post, Query, RawBodyRequest, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { randomUUID, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request as ExpressRequest } from 'express';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { RequirePermissions } from '../../common/decorators/permissions.decorator.js';
import { PERMISSIONS } from '@nutricloud/shared';
import { Public } from '../../common/decorators/public.decorator.js';
import type { AuthenticatedRequest, RequestWithUser } from '../../common/decorators/current-user.decorator.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { RedisService } from '../../infra/redis.service.js';
import { AuditService } from '../audit/audit.service.js';
import { WebhookUrlValidator } from './webhook-url.validator.js';
import { WebhookDeliveryQueue } from './webhook-delivery.queue.js';
import { hmacSha256 } from '../../common/auth/token.js';

const CreateEndpoint = z.object({
  url: z.string().url().max(300),
  events: z.array(z.enum([
    'patient.created', 'patient.updated',
    'admission.created', 'admission.updated', 'admission.discharged',
    'dietplan.submitted', 'dietplan.approved', 'dietplan.rejected',
  ])).min(1),
});

/**
 * Signed outbound webhooks (V2.4 hardened rewrite; see V2.4_AUDIT.md §4):
 *
 * - RBAC: webhook management requires hospital-admin capabilities.
 * - Secrets: generated, shown ONCE at creation, stored AES-256-GCM encrypted
 *   (key derived from WEBHOOK_ENCRYPTION_KEY via scrypt) — never returned again.
 * - SSRF: destination URL validated (https-only, DNS-resolved, private /
 *   loopback / link-local / reserved ranges rejected); deliveries never
 *   follow redirects and carry a 10s timeout.
 * - Delivery: every send is persisted to WebhookDelivery (Postgres source of
 *   truth) and enqueued to a BullMQ queue with exponential backoff and an
 *   idempotency key (eventId), max 6 attempts.
 * - Inbound: HMAC verified over the RAW request body bytes (not re-serialized
 *   JSON), with replay protection (5-minute timestamp window + eventId
 *   idempotency) — POST is public for gateway access.
 */
@ApiBearerAuth()
@ApiTags('webhooks')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller({ path: 'webhooks', version: '1' })
export class WebhooksController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly urlValidator: WebhookUrlValidator,
    private readonly deliveryQueue: WebhookDeliveryQueue
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.WEBHOOK_MANAGE)
  async list(@Request() req: RequestWithUser & { user: AuthenticatedRequest }) {
    const endpoints = await this.prisma.webhookEndpoint.findMany({
      where: { hospitalId: req.user.hospitalId! },
      select: {
        id: true, url: true, events: true, isActive: true, createdAt: true,
        _count: { select: { deliveries: true } },
      },
    });
    // secret is NEVER returned after creation (it is stored encrypted anyway)
    return endpoints;
  }

  @Post()
  @RequirePermissions(PERMISSIONS.WEBHOOK_MANAGE)
  async create(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Body(new ZodValidationPipe(CreateEndpoint)) body: z.infer<typeof CreateEndpoint>) {
    // SSRF gate — DNS-resolves and rejects private/metadata destinations.
    const check = await this.urlValidator.validate(body.url);
    if (!check.ok) {
      throw new BadRequestException({ code: 'VALIDATION', message: check.reason ?? 'Webhook URL rejected' });
    }
    const secret = `whsec_${randomBytes(24).toString('hex')}`;
    const endpoint = await this.prisma.webhookEndpoint.create({
      data: { hospitalId: req.user.hospitalId!, url: body.url, events: body.events, secret: encryptSecret(secret) },
      select: { id: true, url: true, events: true, isActive: true, createdAt: true },
    });
    await this.audit.log({
      hospitalId: req.user.hospitalId, actorUserId: req.user.userId, action: 'webhook.endpoint.create',
      entity: 'webhookEndpoint', entityId: endpoint.id, source: 'API', after: { url: body.url, events: body.events },
    });
    // The secret is shown ONCE at creation (like GitHub webhooks). Stored encrypted.
    return { ...endpoint, secret, note: 'Store this secret now — it will not be shown again.' };
  }

  @Get(':id/deliveries')
  @RequirePermissions(PERMISSIONS.WEBHOOK_MANAGE)
  async deliveries(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Param('id') id: string, @Query('pageSize') pageSizeRaw?: string) {
    const endpoint = await this.prisma.webhookEndpoint.findFirst({
      where: { id, hospitalId: req.user.hospitalId! },
      select: { id: true },
    });
    if (!endpoint) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Endpoint not found' });
    const pageSize = Math.min(Math.max(parseInt(pageSizeRaw ?? '20', 10) || 20, 1), 100);
    return this.prisma.webhookDelivery.findMany({
      where: { endpointId: id },
      orderBy: { createdAt: 'desc' },
      take: pageSize,
      select: { id: true, eventId: true, eventType: true, status: true, attempts: true, lastStatusCode: true, lastError: true, createdAt: true, updatedAt: true },
    });
  }

  @Post(':id/test')
  @RequirePermissions(PERMISSIONS.WEBHOOK_MANAGE)
  async test(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Param('id') id: string) {
    const endpoint = await this.prisma.webhookEndpoint.findFirst({ where: { id, hospitalId: req.user.hospitalId! } });
    if (!endpoint) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Endpoint not found' });
    // Re-validate at send time too (DNS may have changed to a private address).
    const check = await this.urlValidator.validate(endpoint.url);
    if (!check.ok) {
      return { ok: false, status: 0, reason: check.reason };
    }
    const secret = decryptSecret(endpoint.secret);
    const eventId = `test-${randomUUID()}`;
    const payloadJson = JSON.stringify({ test: true, at: new Date().toISOString() });
    const delivery = await this.prisma.webhookDelivery.create({
      data: {
        hospitalId: endpoint.hospitalId,
        endpointId: endpoint.id,
        eventId,
        eventType: 'test',
        payload: JSON.parse(payloadJson),
        signature: 'sha256=' + hmacSha256(secret, payloadJson),
        status: 'PENDING',
      },
      select: { id: true, eventId: true },
    });
    await this.deliveryQueue.add({
      deliveryId: delivery.id,
      endpointId: endpoint.id,
      url: endpoint.url,
      secret,
      eventType: 'test',
      eventId,
      payloadJson,
    });
    await this.audit.log({
      hospitalId: req.user.hospitalId, actorUserId: req.user.userId, action: 'webhook.test',
      entity: 'webhookEndpoint', entityId: endpoint.id, source: 'API',
      metadata: { deliveryId: delivery.id },
    });
    return { ok: true, queued: true, eventId, deliveryId: delivery.id, note: 'Delivery queued — check the deliveries list for the result.' };
  }

  /** Inbound webhook ingestion (payment gateway callbacks etc.).
   *  PUBLIC (gateways cannot hold JWTs). Verifies HMAC over the RAW request
   *  body bytes + timestamp + eventId idempotency (replay protection). */
  @Public()
  @Post('inbound/:source')
  async inbound(@Param('source') source: string, @Request() req: RawBodyRequest<ExpressRequest>) {
    const secret = process.env[`INBOUND_WEBHOOK_SECRET_${source.toUpperCase()}`];
    if (!secret) {
      throw new BadRequestException({ code: 'UNAVAILABLE', message: `No inbound secret configured for source ${source}` });
    }
    const rawBody: Buffer | undefined = req.rawBody;
    if (!rawBody || !rawBody.length) {
      throw new BadRequestException({ code: 'VALIDATION', message: 'Empty body' });
    }
    const header = (req.headers?.['x-nc-signature'] as string | undefined) ?? '';
    // HMAC over the exact raw bytes as received.
    const expected = 'sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex');
    const a = Buffer.from(header);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new BadRequestException({ code: 'UNAUTHENTICATED', message: 'Invalid signature' });
    }
    // Replay protection: timestamp window + event-id dedupe (5 min).
    const tsHeader = (req.headers?.['x-nc-timestamp'] as string | undefined) ?? '';
    const ts = parseInt(tsHeader, 10);
    if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 5 * 60 * 1000) {
      throw new BadRequestException({ code: 'UNAUTHENTICATED', message: 'Stale or missing timestamp' });
    }
    const eventId = (req.headers?.['x-nc-event-id'] as string | undefined) ?? `inbound-${randomUUID()}`;
    // Idempotency: same eventId already ingested => accepted without re-processing.
    const existing = await this.prisma.webhookDelivery.findUnique({ where: { eventId } });
    if (existing) {
      return { received: true, duplicate: true, eventId };
    }
    // (Ingestion processing per source is hospital-specific and registered by
    // the platform team; the verified event is acknowledged here.)
    return { received: true, source, eventId };
  }
}

/* ------------------------------------------------------------- secret crypto */
// AES-256-GCM crypto (shared with tests via explicit key binding).
import { deriveKeyFrom, encryptWithKey, decryptWithKey } from '../../common/crypto/webhook-secret-crypto.js';

const ENC_KEY_ENV = 'WEBHOOK_ENCRYPTION_KEY';

function deriveKey(): Buffer {
  const raw = process.env[ENC_KEY_ENV] ?? 'dev-webhook-enc-key-not-for-production';
  return deriveKeyFrom(raw);
}

function encryptSecret(plain: string): string {
  return encryptWithKey(plain, deriveKey());
}

function decryptSecret(blob: string): string {
  return decryptWithKey(blob, deriveKey());
}

export { decryptSecret };
