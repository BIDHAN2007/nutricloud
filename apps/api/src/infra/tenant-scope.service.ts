import { Injectable } from '@nestjs/common';
import { TenantScopeResolver } from '../common/guards/tenant-scope.resolver.js';
import { PrismaService } from './prisma.service.js';

type TenantEntity = 'patient' | 'admission' | 'dietPlan' | 'nutritionAssessment' | 'invoice';

/**
 * Prisma-backed resolver used by TenantGuard. Every tenant table exposes
 * hospitalId, so resolution is a single indexed PK lookup.
 */
@Injectable()
export class TenantScopeService extends TenantScopeResolver {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async hospitalIdOf(entity: string, id: string): Promise<string | null> {
    switch (entity as TenantEntity) {
      case 'patient':
        return (await this.prisma.patient.findUnique({ where: { id }, select: { hospitalId: true } }))?.hospitalId ?? null;
      case 'admission':
        return (await this.prisma.admission.findUnique({ where: { id }, select: { hospitalId: true } }))?.hospitalId ?? null;
      case 'dietPlan':
        return (await this.prisma.dietPlan.findUnique({ where: { id }, select: { hospitalId: true } }))?.hospitalId ?? null;
      case 'nutritionAssessment':
        return (await this.prisma.nutritionAssessment.findUnique({ where: { id }, select: { hospitalId: true } }))?.hospitalId ?? null;
      case 'invoice':
        return (await this.prisma.invoice.findUnique({ where: { id }, select: { hospitalId: true } }))?.hospitalId ?? null;
      default:
        return null;
    }
  }
}
