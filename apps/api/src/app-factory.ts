import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { json, urlencoded } from 'express';
import type { RawBodyRequest } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { TransformInterceptor } from './common/interceptors/transform.interceptor.js';
import { AppConfigService } from './config/config.service.js';
import { httpAdapter } from './common/adapters/http-adapter.js';

export interface ConfiguredNestApp {
  app: NestExpressApplication;
  prefix: string;
  version: string;
  env: string;
  origins: string[];
}

/**
 * Shared NestJS Express application factory used by both:
 *   1. Standalone server (`main.ts` — adds Swagger, Socket.IO & listen)
 *   2. Vercel serverless handler (`serverless.ts` — calls app.init() & exports Express handler)
 */
export async function createConfiguredApp(): Promise<ConfiguredNestApp> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });

  const appCfg = app.get(AppConfigService);
  const env = appCfg.get('NODE_ENV');
  const prefix = appCfg.get('API_PREFIX');
  const version = appCfg.get('API_VERSION');

  app.set('trust proxy', 1);

  // security headers
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  // rawBody: inbound webhook HMAC is verified over the exact raw bytes.
  app.use(
    json({
      limit: '1mb',
      verify: (req: RawBodyRequest<import('express').Request>, _res, buf) => {
        (req as { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  app.use(urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  // CORS — explicit allow-list, credentials for cookies
  const rawOrigins = appCfg.get('CORS_ORIGINS');
  const origins = rawOrigins
    ? rawOrigins.split(',').map((s) => s.trim()).filter(Boolean)
    : [appCfg.get('WEB_ORIGIN')];
  app.enableCors({
    origin: origins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-NC-Signature', 'X-NC-Event'],
    maxAge: 600,
  });

  // global guards + filters + interceptors
  app.useGlobalGuards(...httpAdapter.globalGuards(app));
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new TransformInterceptor());

  // API versioning: /api/v1/...
  app.setGlobalPrefix(prefix, { exclude: ['/'] });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: version });

  return { app, prefix, version, env, origins };
}
