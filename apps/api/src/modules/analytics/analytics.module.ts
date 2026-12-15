import { InfraModule } from '../../infra/infra.module.js';
import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller.js';

@Module({
  imports: [InfraModule],
  controllers: [AnalyticsController],
})
export class AnalyticsModule {}
