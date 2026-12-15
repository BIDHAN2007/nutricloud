import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permission, AppRole } from '@nutricloud/shared';
import { roleHas } from '@nutricloud/shared';
import { REQUIRE_PERMISSIONS_KEY } from '../decorators/permissions.decorator.js';
import type { AuthenticatedRequest, RequestWithUser } from '../decorators/current-user.decorator.js';

/**
 * RBAC guard. Requires JwtAuthGuard to have run first (attaches req.user).
 * A route passes when the user's role grants ALL required permissions.
 * SUPER_ADMIN bypasses. Without req.user => 401 (not 403) so public routes
 * can compose @Public() before this guard.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission[]>(REQUIRE_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const req = context.switchToHttp().getRequest<RequestWithUser>();
    const user = req.user;
    if (!user) return false;

    return required.every((p) => roleHas(user.role as AppRole, p));
  }
}
