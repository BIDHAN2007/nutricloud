import { Module } from '@nestjs/common';
import { InfraModule } from '../../infra/infra.module.js';
import { BillingController } from './billing.controller.js';
import { AuditModule } from '../audit/audit.module.js';

@Module({
  imports: [InfraModule,AuditModule],
  controllers: [BillingController],
})
export class BillingModule {}
