import { Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';
import { RedisService } from './redis.service.js';
import { SessionRevocationService } from './session-revocation.service.js';
import { TenantScopeService } from './tenant-scope.service.js';
import { TenantScopeResolver } from '../common/guards/tenant-scope.resolver.js';
import { Msg91Service } from './providers/msg91.service.js';
import { ResendService } from './providers/resend.service.js';
import { GoogleOAuthService } from './providers/google-oauth.service.js';
import { OpenAiService } from './providers/openai.service.js';
import { AppConfigService } from '../config/config.service.js';

/**
 * Owns and exports all infrastructure singletons. Feature modules import
 * InfraModule; the app module imports it once. Factory functions read env
 * directly so the providers are created exactly once.
 */
const singletons = [
  { provide: PrismaService, useFactory: (): PrismaService => new PrismaService() },
  {
    provide: RedisService,
    useFactory: (): RedisService => {
      const mode = process.env.REDIS_MODE === 'memory' ? 'memory' : 'redis';
      return new RedisService(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', mode);
    },
  },
  { provide: SessionRevocationService, useFactory: (redis: RedisService) => new SessionRevocationService(redis), inject: [RedisService] },
  { provide: Msg91Service, useFactory: () => new Msg91Service(process.env.MSG91_AUTH_KEY, process.env.MSG91_TEMPLATE_ID_MOBILE_LOGIN) },
  { provide: ResendService, useFactory: () => new ResendService(process.env.RESEND_API_KEY, process.env.RESEND_FROM_EMAIL ?? 'NutriCloud <onboarding@resend.dev>') },
  { provide: GoogleOAuthService, useFactory: () => new GoogleOAuthService(process.env.GOOGLE_CLIENT_ID) },
  { provide: OpenAiService, useFactory: () => new OpenAiService(process.env.OPENAI_API_KEY, process.env.AI_MODEL ?? 'gpt-4o-mini') },
  AppConfigService,
];

@Module({
  providers: [
    ...singletons,
    { provide: TenantScopeResolver, useExisting: TenantScopeService },
    TenantScopeService,
  ],
  exports: [...singletons, TenantScopeResolver, TenantScopeService],
})
export class InfraModule {}