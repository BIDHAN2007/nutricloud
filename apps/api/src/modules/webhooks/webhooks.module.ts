import { Module } from '@nestjs/common';
import { InfraModule } from '../../infra/infra.module.js';
import { WebhooksController } from './webhooks.controller.js';
import { WebhookUrlValidator } from './webhook-url.validator.js';
import { WebhookDeliveryQueue } from './webhook-delivery.queue.js';
import { AuditModule } from '../audit/audit.module.js';
import { RealtimeModule } from '../../websockets/realtime.module.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { RedisService } from '../../infra/redis.service.js';
import type { Redis as RedisType } from 'ioredis';

@Module({
  imports: [InfraModule, AuditModule, RealtimeModule],
  controllers: [WebhooksController],
  providers: [
    WebhookUrlValidator,
    {
      provide: WebhookDeliveryQueue,
      inject: [RedisService, PrismaService],
      useFactory: (redis: RedisService, prisma: PrismaService) =>
        new WebhookDeliveryQueue(redis.isMemoryMode ? null : (redis.connection as RedisType), {
          updateDelivery: async (input) => {
            await prisma.webhookDelivery.update({
              where: { id: input.deliveryId },
              data: {
                status: input.status,
                attempts: input.attempts,
                ...(input.lastStatusCode !== undefined ? { lastStatusCode: input.lastStatusCode } : {}),
                ...(input.lastError !== undefined ? { lastError: input.lastError } : {}),
                ...(input.status === 'DELIVERED' || input.status === 'FAILED' ? { nextAttemptAt: null } : { nextAttemptAt: new Date(Date.now() + 30_000) }),
              },
            });
          },
        }),
    },
  ],
  exports: [WebhookDeliveryQueue],
})
export class WebhooksModule {}
