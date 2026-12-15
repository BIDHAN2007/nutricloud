import { SetMetadata } from '@nestjs/common';

export const TENANT_ENTITY_KEY = 'nutricloud:tenantEntity';

/**
 * Marks a route as addressing a single tenant-owned row by id param.
 * The TenantGuard verifies the row's hospital matches the caller's hospital.
 * Usage: @TenantScoped('patient') on GET /patients/:id.
 */
export const TenantScoped = (entity: 'patient' | 'admission' | 'dietPlan' | 'nutritionAssessment' | 'invoice') =>
  SetMetadata(TENANT_ENTITY_KEY, entity);
