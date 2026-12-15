import { Body, Controller, Get, Param, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ListQuery, PatientCreate, PatientUpdate, type PaginationQueryType } from '@nutricloud/shared';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { RequirePermissions } from '../../common/decorators/permissions.decorator.js';
import { TenantScoped } from '../../common/decorators/tenant-scoped.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { TenantGuard } from '../../common/guards/tenant.guard.js';
import type { AuthenticatedRequest, RequestWithUser } from '../../common/decorators/current-user.decorator.js';
import { PatientsService } from './patients.service.js';

@ApiBearerAuth()
@ApiTags('patients')
@UseGuards(JwtAuthGuard, PermissionsGuard, TenantGuard)
@Controller({ path: 'patients', version: '1' })
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Get()
  @RequirePermissions('patient:read')
  list(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Query(new ZodValidationPipe(ListQuery)) q: PaginationQueryType
  ) {
    const hospitalId = req.user.hospitalId!;
    return this.patients.list(hospitalId, q);
  }

  @Get(':id')
  @TenantScoped('patient')
  @RequirePermissions('patient:read')
  profile(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Param('id') id: string) {
    return this.patients.profile(req.user.hospitalId!, id);
  }

  @Post()
  @RequirePermissions('patient:create')
  create(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Body(new ZodValidationPipe(PatientCreate)) body: import('@nutricloud/shared').PatientCreateInput
  ) {
    return this.patients.create(req.user.hospitalId!, req.user.userId, body);
  }

  @Patch(':id')
  @TenantScoped('patient')
  @RequirePermissions('patient:update')
  update(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Param('id') id: string,
    @Body(new ZodValidationPipe(PatientUpdate)) body: import('@nutricloud/shared').PatientUpdateInput
  ) {
    return this.patients.update(req.user.hospitalId!, req.user.userId, id, body);
  }
}
