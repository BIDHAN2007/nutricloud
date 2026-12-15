import { CanActivate, ExecutionContext, HttpException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES } from '@nutricloud/shared';
import { TENANT_ENTITY_KEY } from '../decorators/tenant-scoped.decorator.js';
import type { RequestWithUser } from '../decorators/current-user.decorator.js';
// Value import (not `import type`) so design:paramtypes can reference the
// abstract class as an injection token.
import { TenantScopeResolver } from './tenant-scope.resolver.js';

/**
 * Tenant isolation guard for routes addressing a single record by :id.
 * Verifies the addressed row belongs to the caller's hospital.
 * Cross-hospital ID probing gets a 403 TENANT_VIOLATION.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly resolver: TenantScopeResolver
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const entity = this.reflector.getAllAndOverride<string>(TENANT_ENTITY_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const req = context.switchToHttp().getRequest<RequestWithUser & { params: Record<string, string> }>();
    const user = req.user;
    // Public routes (no user attached by JwtAuthGuard) pass; JwtAuthGuard
    // already rejects unauthenticated access to protected routes.
    if (!user) return true;
    if (!user.hospitalId) return true; // SUPER_ADMIN may address any tenant row.
    if (!entity) return true;

    const id = req.params?.id ?? req.params?.[`${entity}Id`];
    if (!id) return true;

    const ownerHospitalId = await this.resolver.hospitalIdOf(entity, id);
    if (ownerHospitalId === null) return true; // unknown row: let the service 404 it
    if (ownerHospitalId !== user.hospitalId) {
      throw new HttpException(
        { code: ERROR_CODES.TENANT_VIOLATION, message: 'Resource belongs to another hospital' },
        403
      );
    }
    return true;
  }
}
