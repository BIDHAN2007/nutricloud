import { Module } from '@nestjs/common';
import { InfraModule } from '../../infra/infra.module.js';
import { NutritionController } from './nutrition.controller.js';
import { AuditModule } from '../audit/audit.module.js';

@Module({
  imports: [InfraModule,AuditModule],
  controllers: [NutritionController],
})
export class NutritionModule {}
