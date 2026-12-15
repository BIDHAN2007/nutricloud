import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma.service.js';
import { RedisService } from '../../infra/redis.service.js';

export interface AuditEntry {
  hospitalId: string | null;
  actorUserId?: string | null;
  actorRole?: string | null;
  action: string;
  entity?: string | null;
  entityId?: string | null;
  patientId?: string | null;
  admissionId?: string | null;
  dietPlanId?: string | null;
  source: 'API' | 'WS' | 'MCP' | 'AI' | 'JOB' | 'SYSTEM';
  ip?: string | null;
  userAgent?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
}

/**
 * Audit trail writer. Every consequential action (create/update/approve,
 * MCP tool call, AI generation, auth events) lands here. Writes are
 * non-blocking failures (an audit error must not break the request), but
 * logged loudly.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit');

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService
  ) {}

  async log(entry: AuditEntry): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          hospitalId: entry.hospitalId ?? null,
          actorUserId: entry.actorUserId ?? null,
          actorRole: entry.actorRole ?? null,
          action: entry.action,
          entity: entry.entity ?? null,
          entityId: entry.entityId ?? null,
          patientId: entry.patientId ?? null,
          admissionId: entry.admissionId ?? null,
          dietPlanId: entry.dietPlanId ?? null,
          source: entry.source,
          ip: entry.ip ?? null,
          userAgent: entry.userAgent ?? null,
          before: entry.before === undefined ? undefined : (JSON.parse(JSON.stringify(entry.before)) as never),
          after: entry.after === undefined ? undefined : (JSON.parse(JSON.stringify(entry.after)) as never),
          metadata: entry.metadata === undefined ? undefined : (JSON.parse(JSON.stringify(entry.metadata)) as never),
        },
      });
    } catch (e) {
      // Audit failures are serious but must not take down requests.
      this.logger.error(`Audit write failed for ${entry.action}: ${(e as Error).message}`);
    }
  }

  async list(hospitalId: string, opts: { page: number; pageSize: number; action?: string; actorUserId?: string; source?: string }) {
    const where = {
      hospitalId,
      ...(opts.action ? { action: { contains: opts.action } } : {}),
      ...(opts.actorUserId ? { actorUserId: opts.actorUserId } : {}),
      ...(opts.source ? { source: opts.source } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (opts.page - 1) * opts.pageSize,
        take: opts.pageSize,
        include: { actor: { select: { fullName: true, role: true } } },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { data: rows, meta: { page: opts.page, pageSize: opts.pageSize, total, totalPages: Math.ceil(total / opts.pageSize) } };
  }
}
