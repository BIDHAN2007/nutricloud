import { Module } from '@nestjs/common';
import { InfraModule } from '../../infra/infra.module.js';
import { StaffController } from './staff.controller.js';
import { AuditModule } from '../audit/audit.module.js';

@Module({
  imports: [InfraModule,AuditModule],
  controllers: [StaffController],
})
export class StaffModule {}
