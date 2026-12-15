import { Module } from '@nestjs/common';
import { InfraModule } from '../../infra/infra.module.js';
import { DietPlansController } from './diet-plans.controller.js';
import { AuditModule } from '../audit/audit.module.js';
import { RealtimeModule } from '../../websockets/realtime.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';

@Module({
  imports: [InfraModule,AuditModule, RealtimeModule, NotificationsModule],
  controllers: [DietPlansController],
})
export class DietPlansModule {}
