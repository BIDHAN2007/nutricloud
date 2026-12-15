import {
  BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Post,
  Query, Request, UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AdmissionCreate, AdmissionUpdate, ListQuery, type PaginationQueryType } from '@nutricloud/shared';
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

/**
 * Admissions: create, assign doctor/dietitian, discharge. Every mutation
 * emits the matching realtime event to the hospital room.
 */
@ApiBearerAuth()
@ApiTags('admissions')
@UseGuards(JwtAuthGuard, PermissionsGuard, TenantGuard)
@Controller({ path: 'admissions', version: '1' })
export class AdmissionsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService
  ) {}

  @Get()
  @RequirePermissions('admission:read')
  async list(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Query(new ZodValidationPipe(ListQuery)) q: PaginationQueryType,
    @Query('status') status?: string,
  ) {
    const hospitalId = req.user.hospitalId!;
    const validStatus = status === 'ADMITTED' || status === 'DISCHARGED' ? status : undefined;
    const where = {
      hospitalId,
      ...(validStatus ? { status: validStatus } : {}),
      ...(q.search ? { OR: [{ patient: { fullName: { contains: q.search, mode: 'insensitive' as const } } }, { reason: { contains: q.search, mode: 'insensitive' as const } }] } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.admission.findMany({
        where, orderBy: { [q.sortBy ?? 'admittedAt']: q.sortOrder },
        skip: (q.page - 1) * q.pageSize, take: q.pageSize,
        include: {
          patient: { select: { id: true, mrn: true, fullName: true, bloodGroup: true } },
          doctor: { select: { id: true, fullName: true } },
          dietitian: { select: { id: true, fullName: true } },
        },
      }),
      this.prisma.admission.count({ where }),
    ]);
    return { data: rows, meta: { page: q.page, pageSize: q.pageSize, total, totalPages: Math.ceil(total / q.pageSize) } };
  }

  @Get(':id')
  @TenantScoped('admission')
  @RequirePermissions('admission:read')
  async detail(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Param('id') id: string) {
    const admission = await this.prisma.admission.findFirst({
      where: { id, hospitalId: req.user.hospitalId! },
      include: {
        patient: true,
        doctor: { select: { id: true, fullName: true, department: true } },
        dietitian: { select: { id: true, fullName: true } },
        dietPlans: { orderBy: { createdAt: 'desc' }, select: { id: true, title: true, status: true } },
        assessments: { orderBy: { createdAt: 'desc' }, take: 3 },
      },
    });
    if (!admission) throw new NotFoundException('Admission not found');
    return admission;
  }

  @Post()
  @RequirePermissions('admission:create')
  async create(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Body(new ZodValidationPipe(AdmissionCreate)) body: import('@nutricloud/shared').AdmissionCreateInput
  ) {
    const hospitalId = req.user.hospitalId!;
    // patient must belong to this hospital (FK also enforces at DB layer)
    const patient = await this.prisma.patient.findFirst({ where: { id: body.patientId, hospitalId } });
    if (!patient) throw new BadRequestException({ code: 'VALIDATION', message: 'Patient not found in this hospital' });
    if (body.doctorId) {
      const doc = await this.prisma.user.findFirst({ where: { id: body.doctorId, hospitalId, role: 'DOCTOR' } });
      if (!doc) throw new BadRequestException({ code: 'VALIDATION', message: 'Doctor not found in this hospital' });
    }
    if (body.dietitianId) {
      const d = await this.prisma.user.findFirst({ where: { id: body.dietitianId, hospitalId, role: 'DIETITIAN' } });
      if (!d) throw new BadRequestException({ code: 'VALIDATION', message: 'Dietitian not found in this hospital' });
    }
    const admission = await this.prisma.admission.create({
      data: {
        hospitalId, patientId: body.patientId,
        doctorId: body.doctorId ?? null, dietitianId: body.dietitianId ?? null,
        reason: body.reason, wardType: body.wardType, bedNumber: body.bedNumber ?? null,
        admittingDoctorNotes: body.admittingDoctorNotes ?? null,
      },
      include: { patient: { select: { fullName: true, mrn: true } } },
    });
    await this.audit.log({
      hospitalId, actorUserId: req.user.userId, action: 'admission.create', entity: 'admission', entityId: admission.id,
      admissionId: admission.id, patientId: admission.patientId, source: 'API', after: { ward: admission.wardType, bed: admission.bedNumber },
    });
    await this.realtime.emitToHospital(hospitalId, 'admission:created', {
      admission: { id: admission.id, patient: admission.patient.fullName, ward: admission.wardType, bed: admission.bedNumber, status: admission.status },
    });
    await this.realtime.pushActivity(hospitalId, { kind: 'admission:created', text: `${patient.fullName} admitted (${admission.wardType})`, at: new Date().toISOString() });
    if (body.doctorId) {
      await this.realtime.emitToUser(body.doctorId, 'notification:new', { title: 'New admission', body: `${patient.fullName} assigned to you`, severity: 'INFO' });
    }
    return admission;
  }

  @Patch(':id')
  @TenantScoped('admission')
  @RequirePermissions('admission:update')
  async update(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AdmissionUpdate)) body: import('@nutricloud/shared').AdmissionUpdateInput
  ) {
    const hospitalId = req.user.hospitalId!;
    const existing = await this.prisma.admission.findFirst({ where: { id, hospitalId } });
    if (!existing) throw new NotFoundException('Admission not found');

    const doctorBefore = existing.doctorId;
    const dietitianBefore = existing.dietitianId;

    const admission = await this.prisma.admission.update({
      where: { id },
      data: {
        ...(body.doctorId !== undefined ? { doctorId: body.doctorId } : {}),
        ...(body.dietitianId !== undefined ? { dietitianId: body.dietitianId } : {}),
        ...(body.wardType !== undefined ? { wardType: body.wardType } : {}),
        ...(body.bedNumber !== undefined ? { bedNumber: body.bedNumber } : {}),
        ...(body.status !== undefined ? { status: body.status, dischargedAt: body.status === 'DISCHARGED' ? new Date() : undefined } : {}),
        ...(body.dischargeNotes !== undefined ? { dischargeNotes: body.dischargeNotes } : {}),
      },
      include: { patient: { select: { fullName: true } } },
    });

    if (body.doctorId && body.doctorId !== doctorBefore) {
      await this.realtime.emitToHospital(hospitalId, 'admission:doctor_assigned', {
        admissionId: id, doctorId: body.doctorId, patient: admission.patient.fullName,
      });
      await this.realtime.emitToUser(body.doctorId, 'notification:new', { title: 'Doctor assignment', body: `You are now attending ${admission.patient.fullName}`, severity: 'INFO' });
    }
    if (body.dietitianId && body.dietitianId !== dietitianBefore) {
      await this.realtime.emitToHospital(hospitalId, 'admission:dietitian_assigned', { admissionId: id, dietitianId: body.dietitianId });
      await this.realtime.emitToUser(body.dietitianId, 'notification:new', { title: 'Dietitian assignment', body: `Nutrition care assigned for ${admission.patient.fullName}`, severity: 'INFO' });
    }
    if (body.status === 'DISCHARGED') {
      await this.realtime.emitToHospital(hospitalId, 'admission:discharged', { admissionId: id, patient: admission.patient.fullName });
    }
    await this.audit.log({
      hospitalId, actorUserId: req.user.userId, action: 'admission.update', entity: 'admission', entityId: id, admissionId: id,
      patientId: admission.patientId, source: 'API', before: { doctorId: doctorBefore, dietitianId: dietitianBefore, status: existing.status }, after: { doctorId: admission.doctorId, dietitianId: admission.dietitianId, status: admission.status },
    });
    return admission;
  }
}
