import { Controller, Get, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { RequirePermissions } from '../../common/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import type { AuthenticatedRequest, RequestWithUser } from '../../common/decorators/current-user.decorator.js';
import { PrismaService } from '../../infra/prisma.service.js';

const StatsQuery = z.object({ days: z.coerce.number().int().min(1).max(90).default(7) });

/**
 * Hospital analytics: live operational counters + 7-day trends.
 * Hospital-scoped by construction; feeds live dashboards via WS.
 */
@ApiBearerAuth()
@ApiTags('analytics')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller({ path: 'analytics', version: '1' })
export class AnalyticsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('dashboard')
  @RequirePermissions('analytics:read', 'diet_plan:read')
  async dashboard(@Request() req: RequestWithUser & { user: AuthenticatedRequest }) {
    const hospitalId = req.user.hospitalId!;
    const [activeAdmissions, pendingPlans, patientsTotal, revenueAgg, dietitiansActive] = await Promise.all([
      this.prisma.admission.count({ where: { hospitalId, status: 'ADMITTED' } }),
      this.prisma.dietPlan.count({ where: { hospitalId, status: 'PENDING_APPROVAL' } }),
      this.prisma.patient.count({ where: { hospitalId } }),
      this.prisma.invoice.aggregate({ where: { hospitalId, status: { not: 'VOID' } }, _sum: { total: true } }),
      this.prisma.user.count({ where: { hospitalId, role: 'DIETITIAN', isActive: true } }),
    ]);
    return {
      activeAdmissions,
      pendingApprovals: pendingPlans,
      patientsTotal,
      revenueTotalInr: revenueAgg._sum.total ?? 0,
      dietitiansActive,
      generatedAt: new Date().toISOString(),
    };
  }

  @Get('trends')
  @RequirePermissions('analytics:read')
  async trends(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Query(new ZodValidationPipe(StatsQuery)) q: z.infer<typeof StatsQuery>) {
    const hospitalId = req.user.hospitalId!;
    const since = new Date(Date.now() - q.days * 24 * 3600 * 1000);
    const stats = await this.prisma.hospitalStatistic.findMany({
      where: { hospitalId, statDate: { gte: since } },
      orderBy: { statDate: 'asc' },
    });
    return { windowDays: q.days, points: stats };
  }

  @Get('wards')
  @RequirePermissions('analytics:read', 'admission:read')
  async wardBreakdown(@Request() req: RequestWithUser & { user: AuthenticatedRequest }) {
    const hospitalId = req.user.hospitalId!;
    const rows = await this.prisma.admission.groupBy({
      by: ['wardType'],
      where: { hospitalId, status: 'ADMITTED' },
      _count: { _all: true },
    });
    return rows.map((r) => ({ wardType: r.wardType, count: r._count._all }));
  }
}
