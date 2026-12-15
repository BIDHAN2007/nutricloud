import {
  BadRequestException, Body, Controller, Get, NotFoundException, Param, Post,
  Query, Request, UseGuards, HttpCode,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DietPlanCreate, DietPlanReview, ListQuery, checkAllergyConflicts, type PaginationQueryType } from '@nutricloud/shared';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { RequirePermissions } from '../../common/decorators/permissions.decorator.js';
import { TenantScoped } from '../../common/decorators/tenant-scoped.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { TenantGuard } from '../../common/guards/tenant.guard.js';
import type { AuthenticatedRequest, RequestWithUser } from '../../common/decorators/current-user.decorator.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimeService } from '../../websockets/realtime.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

/**
 * Diet plans + approval workflow:
 *   DRAFT -> (submit by dietitian) PENDING_APPROVAL -> (doctor/admin review)
 *   APPROVED (plan becomes ACTIVE guideline) | REJECTED (with notes).
 * The reviewing doctor/admin must belong to the same hospital.
 */
@ApiBearerAuth()
@ApiTags('diet-plans')
@UseGuards(JwtAuthGuard, PermissionsGuard, TenantGuard)
@Controller({ path: 'diet-plans', version: '1' })
export class DietPlansController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService
  ) {}

  @Get()
  @RequirePermissions('diet_plan:read')
  async list(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Query(new ZodValidationPipe(ListQuery)) q: PaginationQueryType
  ) {
    const hospitalId = req.user.hospitalId!;
    const where = {
      hospitalId,
      ...(q.search ? { OR: [{ title: { contains: q.search, mode: 'insensitive' as const } }, { patient: { fullName: { contains: q.search, mode: 'insensitive' as const } } }] } : {}),
      ...(req.user.role === 'DIETITIAN' ? {} : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.dietPlan.findMany({
        where, orderBy: { [q.sortBy ?? 'createdAt']: q.sortOrder },
        skip: (q.page - 1) * q.pageSize, take: q.pageSize,
        include: {
          patient: { select: { id: true, fullName: true, mrn: true, allergies: true } },
          author: { select: { id: true, fullName: true } },
        },
      }),
      this.prisma.dietPlan.count({ where }),
    ]);
    return { data: rows, meta: { page: q.page, pageSize: q.pageSize, total, totalPages: Math.ceil(total / q.pageSize) } };
  }

  @Get('pending')
  @RequirePermissions('diet_plan:read')
  async pending(@Request() req: RequestWithUser & { user: AuthenticatedRequest }) {
    const hospitalId = req.user.hospitalId!;
    const rows = await this.prisma.dietPlan.findMany({
      where: { hospitalId, status: 'PENDING_APPROVAL' },
      orderBy: { createdAt: 'asc' },
      take: 50,
      include: {
        patient: { select: { id: true, fullName: true, mrn: true, allergies: true, chronicConditions: true, bloodGroup: true, dateOfBirth: true } },
        author: { select: { id: true, fullName: true } },
      },
    });
    return rows;
  }

  @Get(':id')
  @TenantScoped('dietPlan')
  @RequirePermissions('diet_plan:read')
  async detail(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Param('id') id: string) {
    const plan = await this.prisma.dietPlan.findFirst({
      where: { id, hospitalId: req.user.hospitalId! },
      include: {
        patient: true, author: { select: { fullName: true } },
        approvals: { include: { reviewer: { select: { fullName: true, role: true } } }, orderBy: { createdAt: 'desc' } },
        assessment: true,
      },
    });
    if (!plan) throw new NotFoundException('Diet plan not found');
    return plan;
  }

  @Post()
  @RequirePermissions('diet_plan:create')
  async create(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Body(new ZodValidationPipe(DietPlanCreate)) body: import('@nutricloud/shared').DietPlanCreateInput
  ) {
    const hospitalId = req.user.hospitalId!;
    const patient = await this.prisma.patient.findFirst({ where: { id: body.patientId, hospitalId } });
    if (!patient) throw new BadRequestException({ code: 'VALIDATION', message: 'Patient not found in this hospital' });

    // Allergy safety net (also runs on submit and approve)
    const foods = body.meals.flatMap((m: { foodItems: string[] }) => m.foodItems);
    const conflicts = checkAllergyConflicts(patient.allergies, foods);
    if (conflicts.length) {
      throw new BadRequestException({
        code: 'ALLERGY_CONFLICT',
        message: 'Diet plan conflicts with documented allergies',
        details: conflicts,
      });
    }

    const plan = await this.prisma.dietPlan.create({
      data: {
        hospitalId, patientId: body.patientId, admissionId: body.admissionId ?? null,
        assessmentId: body.assessmentId ?? null, authorId: req.user.userId,
        title: body.title, targetCaloriesKcal: body.targetCaloriesKcal,
        proteinG: body.proteinG ?? null, carbsG: body.carbsG ?? null, fatsG: body.fatsG ?? null,
        dietType: body.dietType, meals: body.meals as never,
        specialInstructions: body.specialInstructions ?? null,
        status: 'DRAFT',
      },
    });
    await this.audit.log({
      hospitalId, actorUserId: req.user.userId, action: 'dietplan.create', entity: 'dietPlan', entityId: plan.id,
      dietPlanId: plan.id, patientId: patient.id, source: 'API', after: { title: plan.title, status: plan.status },
    });
    return plan;
  }

  @Post(':id/submit')
  @TenantScoped('dietPlan')
  @RequirePermissions('diet_plan:submit')
  async submit(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Param('id') id: string
  ) {
    const hospitalId = req.user.hospitalId!;
    const plan = await this.prisma.dietPlan.findFirst({ where: { id, hospitalId }, include: { patient: true } });
    if (!plan) throw new NotFoundException('Diet plan not found');
    if (plan.status !== 'DRAFT') throw new BadRequestException({ code: 'CONFLICT', message: `Only DRAFT plans can be submitted (current: ${plan.status})` });

    // Re-check allergies at submission time
    const foods = ((plan.meals as { foodItems: string[] }[]) ?? []).flatMap((m) => m.foodItems ?? []);
    const conflicts = checkAllergyConflicts(plan.patient.allergies, foods);
    if (conflicts.length) {
      throw new BadRequestException({ code: 'ALLERGY_CONFLICT', message: 'Allergy conflict detected at submission', details: conflicts });
    }

    const updated = await this.prisma.dietPlan.update({ where: { id }, data: { status: 'PENDING_APPROVAL' } });
    await this.audit.log({
      hospitalId, actorUserId: req.user.userId, action: 'dietplan.submit', entity: 'dietPlan', entityId: id,
      dietPlanId: id, patientId: plan.patientId, source: 'API', after: { status: 'PENDING_APPROVAL' },
    });
    await this.realtime.emitToHospital(hospitalId, 'dietplan:submitted', {
      plan: { id: plan.id, title: plan.title, patient: plan.patient.fullName, author: plan.authorId },
    });
    // Notify all doctors (approvers) of this hospital
    const doctors = await this.prisma.user.findMany({ where: { hospitalId, role: 'DOCTOR', isActive: true } });
    for (const doc of doctors) {
      await this.notifications.create({
        userId: doc.id, hospitalId, category: 'DIET_PLAN_SUBMITTED',
        title: 'Diet plan awaiting approval', body: `"${plan.title}" for ${plan.patient.fullName} by ${req.user.userId === plan.authorId ? 'dietitian' : 'staff'}`,
        severity: 'INFO', link: `/diet-plans/${id}`,
      });
    }
    return updated;
  }

  @Post(':id/approve')
  @TenantScoped('dietPlan')
  @RequirePermissions('diet_plan:approve')
  async approve(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Param('id') id: string,
    @Body(new ZodValidationPipe(DietPlanReview)) body: import('@nutricloud/shared').DietPlanReviewInput
  ) {
    const hospitalId = req.user.hospitalId!;
    const plan = await this.prisma.dietPlan.findFirst({ where: { id, hospitalId }, include: { patient: true, author: true } });
    if (!plan) throw new NotFoundException('Diet plan not found');
    if (plan.status !== 'PENDING_APPROVAL') throw new BadRequestException({ code: 'CONFLICT', message: `Plan is not pending (current: ${plan.status})` });
    if (plan.authorId === req.user.userId) {
      throw new BadRequestException({ code: 'FORBIDDEN', message: 'The author cannot approve their own plan' });
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.dietPlan.update({ where: { id }, data: { status: 'APPROVED', reviewedBy: req.user.userId, reviewedAt: new Date() } }),
      this.prisma.dietPlanApproval.create({
        data: { hospitalId, dietPlanId: id, reviewerId: req.user.userId, decision: 'APPROVED', reviewNotes: body.reviewNotes },
      }),
    ]);
    await this.audit.log({
      hospitalId, actorUserId: req.user.userId, action: 'dietplan.approve', entity: 'dietPlan', entityId: id,
      dietPlanId: id, patientId: plan.patientId, source: 'API', after: { status: 'APPROVED', notes: body.reviewNotes },
    });
    await this.realtime.emitToHospital(hospitalId, 'dietplan:approved', { plan: { id, title: plan.title, patient: plan.patient.fullName } });
    await this.notifications.create({
      userId: plan.authorId, hospitalId, category: 'DIET_PLAN_APPROVED',
      title: 'Diet plan approved', body: `"${plan.title}" approved by ${req.user.role}`, severity: 'SUCCESS', link: `/diet-plans/${id}`,
    });
    return updated;
  }

  @Post(':id/reject')
  @TenantScoped('dietPlan')
  @RequirePermissions('diet_plan:reject')
  async reject(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Param('id') id: string,
    @Body(new ZodValidationPipe(DietPlanReview)) body: import('@nutricloud/shared').DietPlanReviewInput
  ) {
    const hospitalId = req.user.hospitalId!;
    const plan = await this.prisma.dietPlan.findFirst({ where: { id, hospitalId }, include: { patient: true } });
    if (!plan) throw new NotFoundException('Diet plan not found');
    if (plan.status !== 'PENDING_APPROVAL') throw new BadRequestException({ code: 'CONFLICT', message: `Plan is not pending (current: ${plan.status})` });

    const [updated] = await this.prisma.$transaction([
      this.prisma.dietPlan.update({ where: { id }, data: { status: 'REJECTED', reviewedBy: req.user.userId, reviewedAt: new Date() } }),
      this.prisma.dietPlanApproval.create({
        data: { hospitalId, dietPlanId: id, reviewerId: req.user.userId, decision: 'REJECTED', reviewNotes: body.reviewNotes },
      }),
    ]);
    await this.audit.log({
      hospitalId, actorUserId: req.user.userId, action: 'dietplan.reject', entity: 'dietPlan', entityId: id,
      dietPlanId: id, patientId: plan.patientId, source: 'API', after: { status: 'REJECTED', notes: body.reviewNotes },
    });
    await this.realtime.emitToHospital(hospitalId, 'dietplan:rejected', { plan: { id, title: plan.title, patient: plan.patient.fullName, reason: body.reviewNotes } });
    await this.notifications.create({
      userId: plan.authorId, hospitalId, category: 'DIET_PLAN_REJECTED',
      title: 'Diet plan rejected', body: `"${plan.title}": ${body.reviewNotes}`, severity: 'WARNING', link: `/diet-plans/${id}`,
    });
    return updated;
  }
}
