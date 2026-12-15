import { Module } from '@nestjs/common';
import { InfraModule } from '../../infra/infra.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { RealtimeModule } from '../../websockets/realtime.module.js';
import { OrderingController } from './ordering.controller.js';

@Module({
  imports: [InfraModule, AuditModule, RealtimeModule],
  controllers: [OrderingController],
})
export class OrderingModule {}
