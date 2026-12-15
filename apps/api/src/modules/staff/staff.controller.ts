import { Body, Controller, Get, Param, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ListQuery, type PaginationQueryType } from '@nutricloud/shared';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { RequirePermissions } from '../../common/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import type { AuthenticatedRequest, RequestWithUser } from '../../common/decorators/current-user.decorator.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

const RoleFilter = z.object({ role: z.enum(['DOCTOR', 'DIETITIAN', 'RECEPTIONIST', 'NURSE', 'ACCOUNTANT', 'HOSPITAL_ADMIN']).optional() });

// V2.4 (audit A9): validate the update body — bounded strings, no arbitrary payloads.
const StaffUpdate = z.object({
  isActive: z.boolean().optional(),
  department: z.string().trim().min(1).max(80).optional(),
  designation: z.string().trim().min(1).max(80).optional(),
}).strict().refine((v) => Object.keys(v).length > 0, { message: 'At least one field to update' });

@ApiBearerAuth()
@ApiTags('staff')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller({ path: 'staff', version: '1' })
export class StaffController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  /** Directory of hospital staff. Used for assignment pickers + schedules. */
  @Get()
  @RequirePermissions('user:read', 'doctor:read', 'dietitian:read')
  async directory(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Query(new ZodValidationPipe(ListQuery)) q: PaginationQueryType,
    @Query(new ZodValidationPipe(RoleFilter)) role: z.infer<typeof RoleFilter>
  ) {
    const hospitalId = req.user.hospitalId!;
    const where = {
      hospitalId,
      ...(role.role ? { role: role.role } : {}),
      ...(q.search ? { fullName: { contains: q.search, mode: 'insensitive' as const } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where, orderBy: { [q.sortBy ?? 'createdAt']: q.sortOrder },
        skip: (q.page - 1) * q.pageSize, take: q.pageSize,
        include: {
          authIdentity: { select: { email: true, mobile: true } },
          _count: { select: { admissionsAsDoctor: { where: { status: 'ADMITTED' } }, dietPlansCreated: true } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      data: rows.map((u) => ({ ...u, activeAdmissions: u._count.admissionsAsDoctor, plansAuthored: u._count.dietPlansCreated, _count: undefined })),
      meta: { page: q.page, pageSize: q.pageSize, total, totalPages: Math.ceil(total / q.pageSize) },
    };
  }

  @Get('doctors')
  @RequirePermissions('doctor:read')
  doctors(@Request() req: RequestWithUser & { user: AuthenticatedRequest }) {
    return this.prisma.user.findMany({
      where: { hospitalId: req.user.hospitalId!, role: 'DOCTOR', isActive: true },
      select: { id: true, fullName: true, department: true, designation: true, _count: { select: { admissionsAsDoctor: { where: { status: 'ADMITTED' } } } } },
    });
  }

  @Get('dietitians')
  @RequirePermissions('dietitian:read')
  dietitians(@Request() req: RequestWithUser & { user: AuthenticatedRequest }) {
    return this.prisma.user.findMany({
      where: { hospitalId: req.user.hospitalId!, role: 'DIETITIAN', isActive: true },
      select: { id: true, fullName: true, department: true, designation: true, _count: { select: { dietPlansCreated: true } } },
    });
  }

  @Patch(':id')
  @RequirePermissions('user:manage')
  async update(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Param('id') id: string, @Body(new ZodValidationPipe(StaffUpdate)) body: z.infer<typeof StaffUpdate>) {
    const target = await this.prisma.user.findFirst({ where: { id, hospitalId: req.user.hospitalId! } });
    if (!target) throw new (await import('@nestjs/common')).NotFoundException('Staff member not found');
    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        ...(body.department !== undefined ? { department: body.department } : {}),
        ...(body.designation !== undefined ? { designation: body.designation } : {}),
      },
    });
    await this.audit.log({
      hospitalId: req.user.hospitalId, actorUserId: req.user.userId, action: 'user.update', entity: 'user', entityId: id, source: 'API',
      before: { isActive: target.isActive }, after: { isActive: updated.isActive },
    });
    return updated;
  }
}
