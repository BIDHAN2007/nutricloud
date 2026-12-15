import { Module, OnModuleInit } from '@nestjs/common';
import { InfraModule } from '../../infra/infra.module.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { RealtimeModule } from '../../websockets/realtime.module.js';

@Module({
  imports: [InfraModule, RealtimeModule],
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule implements OnModuleInit {
  constructor(private readonly notifications: NotificationsService) {}

  /** Starts the BullMQ worker (queue consumer) when the app boots. */
  onModuleInit(): void {
    this.notifications.startWorker();
  }
}
