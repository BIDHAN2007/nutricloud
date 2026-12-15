import { Module } from '@nestjs/common';
import { InfraModule } from '../../infra/infra.module.js';
import { AdmissionsController } from './admissions.controller.js';
import { AuditModule } from '../audit/audit.module.js';
import { RealtimeModule } from '../../websockets/realtime.module.js';

@Module({
  imports: [InfraModule,AuditModule, RealtimeModule],
  controllers: [AdmissionsController],
})
export class AdmissionsModule {}
