import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Server } from 'socket.io';
import { createConfiguredApp } from './app-factory.js';
import { RealtimeGateway } from './websockets/realtime.gateway.js';
import { RedisService } from './infra/redis.service.js';
import { SessionRevocationService } from './infra/session-revocation.service.js';
import { RealtimeService } from './websockets/realtime.service.js';
import { verifyAccessToken } from './common/auth/token.js';
import { AppConfigService } from './config/config.service.js';

async function bootstrap(): Promise<void> {
  const { app, prefix, version, env, origins } = await createConfiguredApp();
  const appCfg = app.get(AppConfigService);

  // Swagger (dev/staging-only in production unless ENABLE_SWAGGER=true)
  if (env !== 'production' || process.env.ENABLE_SWAGGER === 'true') {
    const swagger = new DocumentBuilder()
      .setTitle('NutriCloud API')
      .setDescription('Multi-tenant hospital management & clinical nutrition SaaS. All responses use the envelope {success, data|error, meta?}.')
      .setVersion('2.4.0')
      .addBearerAuth()
      .build();
    const doc = SwaggerModule.createDocument(app, swagger);
    SwaggerModule.setup(`${prefix}/docs`, app, doc);
  }

  const redis = app.get(RedisService);
  if (!redis.isMemoryMode) {
    // WebSocket on the same HTTP server (path /socket.io), Redis adapter
    const httpServer = app.getHttpServer();
    const io = new Server(httpServer, {
      path: '/socket.io',
      cors: { origin: origins, credentials: true },
      transports: ['websocket', 'polling'],
    });
    const realtime = app.get(RealtimeService);
    const revocation = app.get(SessionRevocationService);
    new RealtimeGateway(
      io,
      realtime,
      redis.subscriber.duplicate(),
      redis.subscriber.duplicate(),
      (token) => {
        try {
          return verifyAccessToken(token);
        } catch {
          return null;
        }
      },
      (sessionId) => revocation.isRevoked(sessionId)
    );
  }

  const port = appCfg.get('PORT');
  await app.listen(port, '0.0.0.0');

  const url = await app.getUrl();
  console.log(`\nNutriCloud API v2 ready on ${url}${prefix}/${version}`);
  console.log(`Swagger docs: ${url}${prefix}/docs`);
  if (!redis.isMemoryMode) {
    console.log(`WS endpoint: ${url.replace('http', 'ws')}/socket.io (Redis adapter ON)`);
  } else {
    console.log('WS endpoint disabled (REDIS_MODE=memory)');
  }
}

void bootstrap();
