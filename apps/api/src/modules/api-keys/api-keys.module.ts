import { Module } from '@nestjs/common';
import { InfraModule } from '../../infra/infra.module.js';
import { ApiKeysController } from './api-keys.controller.js';
import { AuditModule } from '../audit/audit.module.js';

@Module({
  imports: [InfraModule, AuditModule],
  controllers: [ApiKeysController],
})
export class ApiKeysModule {}
