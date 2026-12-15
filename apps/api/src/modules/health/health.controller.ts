import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { RedisService } from '../../infra/redis.service.js';

/**
 * Liveness/readiness with REAL dependency probes (DB round-trip, Redis ping).
 * Deployment platforms (Railway/K8s) use /health/ready for readiness gates.
 */
@Public()
@ApiTags('health')
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService
  ) {}

  @Get()
  live() {
    return { status: 'ok', uptime: process.uptime(), ts: new Date().toISOString() };
  }

  @Get('ready')
  async ready() {
    const checks: Record<string, { ok: boolean; latencyMs?: number; mode?: string; error?: string }> = {};
    try {
      const t0 = Date.now();
      await this.prisma.$queryRaw`select 1`;
      checks.database = { ok: true, latencyMs: Date.now() - t0 };
    } catch (e) {
      checks.database = { ok: false, error: (e as Error).message };
    }
    if (this.redis.isMemoryMode) {
      checks.redis = { ok: true, mode: 'memory' };
    } else {
      try {
        const t0 = Date.now();
        const pong = await this.redis.connection.ping();
        checks.redis = { ok: pong === 'PONG', latencyMs: Date.now() - t0 };
      } catch (e) {
        checks.redis = { ok: false, error: (e as Error).message };
      }
    }
    const allOk = Object.values(checks).every((c) => c.ok);
    return { status: allOk ? 'ready' : 'degraded', checks };
  }
}
