import { SetMetadata } from '@nestjs/common';
import type { Permission } from '@nutricloud/shared';

export const PERMISSION_KEY = 'nutricloud:permissions';
export const REQUIRE_PERMISSIONS_KEY = 'nutricloud:requirePermissions';

/**
 * Route-level permission requirements. The PermissionsGuard checks that the
 * authenticated user's role grants EVERY listed permission (SUPER_ADMIN passes).
 */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(REQUIRE_PERMISSIONS_KEY, permissions);
