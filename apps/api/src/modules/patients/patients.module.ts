import { Module } from '@nestjs/common';
import { InfraModule } from '../../infra/infra.module.js';
import { PatientsController } from './patients.controller.js';
import { PatientsService } from './patients.service.js';
import { AuditModule } from '../audit/audit.module.js';
import { RealtimeModule } from '../../websockets/realtime.module.js';

@Module({
  imports: [InfraModule,AuditModule, RealtimeModule],
  controllers: [PatientsController],
  providers: [PatientsService],
  exports: [PatientsService],
})
export class PatientsModule {}
