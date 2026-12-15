import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { envConfig } from '../../config/index.js';
import { InfraModule } from '../../infra/infra.module.js';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { SessionCookieService } from './session-cookie.service.js';

/**
 * InfraModule provides PrismaService/RedisService/AppConfigService/Msg91/
 * Resend/GoogleOAuth singletons.
 */
@Module({
  imports: [InfraModule, ConfigModule.forFeature(envConfig)],
  controllers: [AuthController],
  providers: [AuthService, SessionCookieService],
  exports: [AuthService],
})
export class AuthModule {}
