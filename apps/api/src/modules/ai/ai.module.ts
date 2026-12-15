import { Module } from '@nestjs/common';
import { InfraModule } from '../../infra/infra.module.js';
import { AiController } from './ai.controller.js';
import { AiAgentService } from './ai-agent.service.js';
import { AuditModule } from '../audit/audit.module.js';

@Module({
  imports: [InfraModule,AuditModule],
  controllers: [AiController],
  providers: [AiAgentService],
  exports: [AiAgentService],
})
export class AiModule {}
