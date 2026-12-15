import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { NutritionAssessmentCreate, ListQuery, calculateRequirements, type PaginationQueryType } from '@nutricloud/shared';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { RequirePermissions } from '../../common/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import type { AuthenticatedRequest, RequestWithUser } from '../../common/decorators/current-user.decorator.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

/**
 * Nutrition assessments — created by dietitians. Requirements are computed
 * server-side by the shared deterministic calculator (never client-supplied).
 */
@ApiBearerAuth()
@ApiTags('nutrition')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller({ path: 'nutrition', version: '1' })
export class NutritionController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  @Post('assessments')
  @RequirePermissions('nutrition:assess')
  async createAssessment(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Body(new ZodValidationPipe(NutritionAssessmentCreate)) body: import('@nutricloud/shared').NutritionAssessmentCreateInput
  ) {
    const hospitalId = req.user.hospitalId!;
    const patient = await this.prisma.patient.findFirst({ where: { id: body.patientId, hospitalId } });
    if (!patient) throw new BadRequestException({ code: 'VALIDATION', message: 'Patient not found in this hospital' });

    const age = yearsSince(patient.dateOfBirth);
    const requirements = calculateRequirements({
      weightKg: body.weightKg, heightCm: body.heightCm, age,
      gender: (['MALE', 'FEMALE', 'OTHER'] as const).includes(patient.gender as 'MALE') ? (patient.gender as 'MALE' | 'FEMALE' | 'OTHER') : 'OTHER',
      activityLevel: body.activityLevel, clinicalCondition: body.clinicalCondition,
    });
    const assessment = await this.prisma.nutritionAssessment.create({
      data: {
        hospitalId, patientId: body.patientId, admissionId: body.admissionId ?? null,
        dietitianId: req.user.userId,
        weightKg: body.weightKg, heightCm: body.heightCm, bmi: requirements.bmi,
        activityLevel: body.activityLevel, clinicalCondition: body.clinicalCondition,
        dietType: body.dietType, allergyNotes: [...patient.allergies, ...(body.allergyNotes ?? [])],
        labNotes: body.labNotes ?? null,
        calculatedRequirements: requirements as never,
      },
    });
    await this.audit.log({
      hospitalId, actorUserId: req.user.userId, action: 'nutrition.assessment.create', entity: 'nutritionAssessment',
      entityId: assessment.id, patientId: patient.id, source: 'API', after: { bmi: requirements.bmi, target: requirements.targetCaloriesKcal },
    });
    return { assessment, requirements };
  }

  @Get('assessments/:patientId')
  @RequirePermissions('nutrition:read')
  async listForPatient(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Param('patientId') patientId: string) {
    const rows = await this.prisma.nutritionAssessment.findMany({
      where: { patientId, hospitalId: req.user.hospitalId! },
      orderBy: { createdAt: 'desc' }, take: 20,
      include: { dietitian: { select: { fullName: true } } },
    });
    if (!rows.length) throw new NotFoundException('No assessments for patient');
    return rows;
  }

  @Post('calculate')
  @RequirePermissions('nutrition:assess')
  calculate(@Body(new ZodValidationPipe(NutritionAssessmentCreate.omit({ patientId: true }))) body: import('@nutricloud/shared').NutritionAssessmentCreateInput) {
    // pure calculator endpoint — no PHI stored, returns computed requirements
    return calculateRequirements({
      weightKg: body.weightKg, heightCm: body.heightCm, age: 40, gender: 'OTHER',
      activityLevel: body.activityLevel, clinicalCondition: body.clinicalCondition,
    });
  }
}

function yearsSince(dob: Date): number {
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
  return Math.max(1, age);
}
