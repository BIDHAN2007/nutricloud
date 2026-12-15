import { Module } from '@nestjs/common';
import { InfraModule } from '../../infra/infra.module.js';
import { AuditService } from './audit.service.js';

@Module({
  imports: [InfraModule],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
