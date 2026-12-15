import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { envConfig } from './config/index.js';
import { InfraModule } from './infra/infra.module.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { HttpThrottlerGuard } from './common/guards/http-throttler.guard.js';
import { PermissionsGuard } from './common/guards/permissions.guard.js';
import { TenantGuard } from './common/guards/tenant.guard.js';

import { AuthModule } from './modules/auth/auth.module.js';
import { PatientsModule } from './modules/patients/patients.module.js';
import { AdmissionsModule } from './modules/admissions/admissions.module.js';
import { NutritionModule } from './modules/nutrition/nutrition.module.js';
import { DietPlansModule } from './modules/diet-plans/diet-plans.module.js';
import { BillingModule } from './modules/billing/billing.module.js';
import { OrderingModule } from './modules/ordering/ordering.module.js';
import { StaffModule } from './modules/staff/staff.module.js';
import { AnalyticsModule } from './modules/analytics/analytics.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { WebhooksModule } from './modules/webhooks/webhooks.module.js';
import { ApiKeysModule } from './modules/api-keys/api-keys.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { AiModule } from './modules/ai/ai.module.js';

/**
 * AppModule: ConfigModule (global), InfraModule (singletons), feature modules,
 * and global APP_GUARD chain: throttling -> JWT auth -> permissions -> tenant isolation.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [envConfig] }),
    // V2.4 (audit A3): global IP throttling. Strict 'auth' profile is applied
    // on the auth endpoints via @Throttle in AuthController.
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: Number(process.env.THROTTLE_TTL_MS ?? 60_000),
        limit: Number(process.env.THROTTLE_LIMIT ?? 300),
      },
      {
        name: 'auth',
        ttl: 60_000,
        limit: 20,
      },
    ]),
    InfraModule,
    AuthModule,
    PatientsModule,
    AdmissionsModule,
    NutritionModule,
    DietPlansModule,
    BillingModule,
    OrderingModule,
    StaffModule,
    AnalyticsModule,
    AuditModule,
    NotificationsModule,
    WebhooksModule,
    ApiKeysModule,
    HealthModule,
    AiModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: HttpThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: TenantGuard },
  ],
})
export class AppModule {}
