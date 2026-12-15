import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ListQuery, PlaceOrder, OrderStatusUpdate, type PaginationQueryType, type PlaceOrderInput, type OrderStatusUpdateInput } from '@nutricloud/shared';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { RequirePermissions } from '../../common/decorators/permissions.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { TenantGuard } from '../../common/guards/tenant.guard.js';
import type { AuthenticatedRequest, RequestWithUser } from '../../common/decorators/current-user.decorator.js';
import { PrismaService } from '../../infra/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimeService } from '../../websockets/realtime.service.js';
import type { Prisma } from '@prisma/client';

/**
 * Cloud-kitchen ordering: menu catalogue + patient meal orders.
 * Pricing is computed SERVER-SIDE only (client sends quantities, never totals):
 *   item total  = Σ unit price × qty
 *   delivery    = ₹20 flat, waived over ₹199 (free for liquid diets — bedside)
 *   tax         = 5% GST on food (India)
 * All reads/writes are hospital-scoped; status transitions are validated.
 */
const DELIVERY_FEE_INR = 20;
const FREE_DELIVERY_OVER_INR = 199;
const GST_RATE = 0.05;

const STATUS_FLOW: Record<string, string[]> = {
  PLACED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['SERVED', 'CANCELLED'],
  SERVED: [],
  CANCELLED: [],
};

@ApiBearerAuth()
@ApiTags('ordering')
@UseGuards(JwtAuthGuard, PermissionsGuard, TenantGuard)
@Controller({ path: 'ordering', version: '1' })
export class OrderingController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
  ) {}

  /* ---------------- Menu catalogue ---------------- */

  @Get('menu')
  @RequirePermissions('menu:read')
  async menu(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Query('dietType') dietType?: string,
    @Query('search') search?: string,
  ) {
    const hospitalId = req.user.hospitalId!;
    const where: Prisma.MenuItemWhereInput = { hospitalId, isAvailable: true };
    if (dietType && dietType !== 'ALL' && ['NORMAL', 'LIQUID', 'BLAND', 'THERAPEUTIC', 'SPECIAL'].includes(dietType)) where.dietType = dietType;
    if (search && search.trim()) where.name = { contains: search.trim(), mode: 'insensitive' };
    const items = await this.prisma.menuItem.findMany({
      where, orderBy: [{ dietType: 'asc' }, { name: 'asc' }],
    });
    return items;
  }

  /* ---------------- Orders ---------------- */

  @Post('orders')
  @RequirePermissions('order:create')
  async placeOrder(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Body(new ZodValidationPipe(PlaceOrder)) body: PlaceOrderInput,
  ) {
    const hospitalId = req.user.hospitalId!;
    const patient = await this.prisma.patient.findFirst({ where: { id: body.patientId, hospitalId } });
    if (!patient) throw new BadRequestException({ code: 'VALIDATION', message: 'Patient not found in this hospital' });

    if (body.admissionId) {
      const adm = await this.prisma.admission.findFirst({ where: { id: body.admissionId, hospitalId, patientId: patient.id, status: 'ADMITTED' } });
      if (!adm) throw new BadRequestException({ code: 'VALIDATION', message: 'No active admission for this patient in this hospital' });
    }

    // Resolve every menu item in one go; quantities stay server-computed.
    const ids = body.items.map((i) => i.menuItemId);
    const menuItems = await this.prisma.menuItem.findMany({ where: { id: { in: ids }, hospitalId, isAvailable: true } });
    const byId = new Map(menuItems.map((m) => [m.id, m]));
    for (const item of body.items) {
      if (!byId.has(item.menuItemId)) throw new BadRequestException({ code: 'VALIDATION', message: 'Menu item unavailable in this hospital' });
    }

    let itemTotal = 0;
    const lineItems = body.items.map((item) => {
      const m = byId.get(item.menuItemId)!;
      const lineTotal = Math.round(Number(m.priceInr) * item.quantity * 100) / 100;
      itemTotal += lineTotal;
      return {
        menuItemId: m.id,
        nameSnapshot: m.name,
        unitPriceInr: m.priceInr,
        quantity: item.quantity,
        lineTotalInr: lineTotal,
        caloriesKcal: m.caloriesKcal * item.quantity,
        proteinG: m.proteinG * item.quantity,
        carbsG: m.carbsG * item.quantity,
        fatG: m.fatG * item.quantity,
      };
    });
    itemTotal = Math.round(itemTotal * 100) / 100;
    const delivery = itemTotal > FREE_DELIVERY_OVER_INR ? 0 : DELIVERY_FEE_INR;
    const tax = Math.round(itemTotal * GST_RATE * 100) / 100;
    const grandTotal = Math.round((itemTotal + delivery + tax) * 100) / 100;

    const order = await this.prisma.patientOrder.create({
      data: {
        hospitalId,
        patientId: patient.id,
        admissionId: body.admissionId ?? null,
        placedById: req.user.userId,
        status: 'PLACED',
        paymentMethod: body.paymentMethod,
        paymentStatus: body.paymentMethod === 'COD' ? 'PENDING' : 'PAID',
        itemTotalInr: itemTotal,
        deliveryInr: delivery,
        taxInr: tax,
        grandTotalInr: grandTotal,
        wardRoom: body.wardRoom,
        bedNumber: body.bedNumber ?? null,
        notes: body.notes ?? null,
        items: { create: lineItems },
      },
      include: { items: true, patient: { select: { fullName: true, mrn: true } } },
    });

    await this.audit.log({
      hospitalId, actorUserId: req.user.userId, actorRole: req.user.role,
      action: 'order.place', entity: 'patientOrder', entityId: order.id, patientId: patient.id,
      source: 'API', after: { items: body.items.length, grandTotalInr: grandTotal, paymentMethod: body.paymentMethod },
    } as never);
    await this.realtime.emitToHospital(hospitalId, 'order:placed', order);
    return order;
  }

  @Get('orders')
  @RequirePermissions('order:read')
  async listOrders(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Query(new ZodValidationPipe(ListQuery)) q: PaginationQueryType,
    @Query('status') status?: string,
  ) {
    const hospitalId = req.user.hospitalId!;
    const where: Prisma.PatientOrderWhereInput = { hospitalId };
    if (status && ['PLACED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'].includes(status)) where.status = status;
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.patientOrder.findMany({
        where, orderBy: { placedAt: q.sortOrder },
        skip: (q.page - 1) * q.pageSize, take: q.pageSize,
        include: {
          items: true,
          patient: { select: { fullName: true, mrn: true } },
          placedBy: { select: { fullName: true } },
        },
      }),
      this.prisma.patientOrder.count({ where }),
    ]);
    return { data: rows, meta: { page: q.page, pageSize: q.pageSize, total, totalPages: Math.ceil(total / q.pageSize) } };
  }

  @Get('orders/:id')
  @RequirePermissions('order:read')
  async orderDetail(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Param('id') id: string,
  ) {
    const order = await this.prisma.patientOrder.findFirst({
      where: { id, hospitalId: req.user.hospitalId! },
      include: {
        items: true,
        patient: { select: { fullName: true, mrn: true } },
        placedBy: { select: { fullName: true } },
      },
    });
    if (!order) throw new NotFoundException('Order not found in this hospital');
    return order;
  }

  @Patch('orders/:id/status')
  @RequirePermissions('order:update_status')
  async updateStatus(
    @Request() req: RequestWithUser & { user: AuthenticatedRequest },
    @Param('id') id: string,
    @Body(new ZodValidationPipe(OrderStatusUpdate)) body: OrderStatusUpdateInput,
  ) {
    const hospitalId = req.user.hospitalId!;
    const order = await this.prisma.patientOrder.findFirst({ where: { id, hospitalId } });
    if (!order) throw new NotFoundException('Order not found in this hospital');
    if (!STATUS_FLOW[order.status]?.includes(body.status)) {
      throw new BadRequestException({ code: 'CONFLICT', message: `Cannot move from ${order.status} to ${body.status}` });
    }
    const updated = await this.prisma.patientOrder.update({
      where: { id },
      data: {
        status: body.status,
        ...(body.status === 'READY' ? { readyAt: new Date() } : {}),
        ...(body.status === 'SERVED' ? { servedAt: new Date() } : {}),
        ...(body.status === 'CANCELLED' ? { cancelledAt: new Date(), paymentStatus: 'PENDING' } : {}),
      },
      include: { items: true, patient: { select: { fullName: true, mrn: true } } },
    });
    await this.audit.log({
      hospitalId, actorUserId: req.user.userId, actorRole: req.user.role,
      action: 'order.status', entity: 'patientOrder', entityId: id, patientId: order.patientId,
      source: 'API', before: { status: order.status }, after: { status: body.status },
    } as never);
    await this.realtime.emitToHospital(hospitalId, 'order:status', updated);
    return updated;
  }
}
