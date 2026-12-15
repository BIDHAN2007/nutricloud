/**
 * HTTP adapter composition: because guards need DI (Reflector + TenantScopeResolver),
 * Nest applies them via APP_GUARD providers instead of global instances.
 * This module exposes those providers; main.ts maps them into the app.
 */
import { APP_GUARD } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { JwtAuthGuard } from '../guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../guards/permissions.guard.js';
import { TenantGuard } from '../guards/tenant.guard.js';

export const guardProviders = [
  { provide: APP_GUARD, useClass: JwtAuthGuard },
  { provide: APP_GUARD, useClass: PermissionsGuard },
  { provide: APP_GUARD, useClass: TenantGuard },
];

/** Not used when APP_GUARD providers are registered (kept for tests). */
export const httpAdapter = {
  globalGuards(app: INestApplication) {
    return [] as never[];
  },
};
