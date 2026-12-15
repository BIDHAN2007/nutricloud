import { BadRequestException, Body, Controller, Get, Param, Post, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InvoiceCreate, ListQuery, type PaginationQueryType } from '@nutricloud/shared';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { RequirePermissions } from '../../common/decorators/permissions.decorator.js';
import { TenantScoped } from '../../common/decorators/tenant-scoped.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { TenantGuard } from '../../common/guards/tenant.guard.js';
import type { AuthenticatedRequest, RequestWithUser } from '../../common/decorators/current-user.decorator.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

@ApiBearerAuth()
@ApiTags('billing')
@UseGuards(JwtAuthGuard, PermissionsGuard, TenantGuard)
@Controller({ path: 'billing', version: '1' })
export class BillingController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  @Get()
  @RequirePermissions('billing:read')
  async list(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Query(new ZodValidationPipe(ListQuery)) q: PaginationQueryType) {
    const hospitalId = req.user.hospitalId!;
    const where = { hospitalId, ...(q.search ? { invoiceNumber: { contains: q.search } } : {}) };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.invoice.findMany({
        where, orderBy: { [q.sortBy ?? 'createdAt']: q.sortOrder },
        skip: (q.page - 1) * q.pageSize, take: q.pageSize,
        include: { patient: { select: { fullName: true, mrn: true } } },
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return { data: rows, meta: { page: q.page, pageSize: q.pageSize, total, totalPages: Math.ceil(total / q.pageSize) } };
  }

  @Post()
  @RequirePermissions('billing:manage')
  async create(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Body(new ZodValidationPipe(InvoiceCreate)) body: import('@nutricloud/shared').InvoiceCreateInput) {
    const hospitalId = req.user.hospitalId!;
    const patient = await this.prisma.patient.findFirst({ where: { id: body.patientId, hospitalId } });
    if (!patient) throw new BadRequestException({ code: 'VALIDATION', message: 'Patient not in this hospital' });
    const subtotal = body.items.reduce((s: number, i: { amount: number }) => s + i.amount, 0);
    const taxAmount = Math.round(subtotal * (body.taxRate / 100) * 100) / 100;
    const total = Math.max(0, subtotal + taxAmount - (body.discount ?? 0));
    const seq = await this.prisma.invoice.count({ where: { hospitalId } });
    const invoiceNumber = `INV-${new Date().getFullYear()}-${String(seq + 1).padStart(5, '0')}`;
    const invoice = await this.prisma.invoice.create({
      data: {
        hospitalId, patientId: body.patientId, admissionId: body.admissionId ?? null,
        invoiceNumber, items: body.items as never, subtotal, taxRate: body.taxRate,
        taxAmount, discount: body.discount ?? 0, total, dueDate: body.dueDate ?? null,
      },
    });
    await this.audit.log({
      hospitalId, actorUserId: req.user.userId, action: 'invoice.create', entity: 'invoice', entityId: invoice.id,
      patientId: body.patientId, source: 'API', after: { invoiceNumber, total },
    });
    return invoice;
  }

  @Post(':id/void')
  @TenantScoped('invoice')
  @RequirePermissions('billing:manage')
  async void(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Param('id') id: string) {
    const existing = await this.prisma.invoice.findFirst({ where: { id, hospitalId: req.user.hospitalId! } });
    if (!existing) throw new BadRequestException({ code: 'NOT_FOUND', message: 'Invoice not found' });
    const updated = await this.prisma.invoice.update({ where: { id }, data: { status: 'VOID' } });
    await this.audit.log({
      hospitalId: req.user.hospitalId, actorUserId: req.user.userId, action: 'invoice.void', entity: 'invoice', entityId: id, source: 'API',
      before: { status: existing.status }, after: { status: 'VOID' },
    });
    return updated;
  }

  @Post(':id/pay')
  @TenantScoped('invoice')
  @RequirePermissions('billing:manage')
  async markPaid(@Request() req: RequestWithUser & { user: AuthenticatedRequest }, @Param('id') id: string) {
    const existing = await this.prisma.invoice.findFirst({ where: { id, hospitalId: req.user.hospitalId! } });
    if (!existing) throw new BadRequestException({ code: 'NOT_FOUND', message: 'Invoice not found' });
    const updated = await this.prisma.invoice.update({ where: { id }, data: { status: 'PAID', paidAt: new Date() } });
    await this.audit.log({
      hospitalId: req.user.hospitalId, actorUserId: req.user.userId, action: 'invoice.pay', entity: 'invoice', entityId: id, source: 'API',
      before: { status: existing.status }, after: { status: 'PAID' },
    });
    return updated;
  }
}
