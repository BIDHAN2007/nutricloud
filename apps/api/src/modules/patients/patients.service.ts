import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimeService } from '../../websockets/realtime.service.js';
import { PatientCreate, PatientUpdate, ListQuery, type PaginationQueryType } from '@nutricloud/shared';
import type { Prisma } from '@prisma/client';

/**
 * Patient service. All reads/writes are hospital-scoped by construction:
 * every query embeds hospitalId from the caller's session; creates derive it
 * from the session too (never from the request body).
 */
@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService
  ) {}

  async list(hospitalId: string, q: PaginationQueryType) {
    const where: Prisma.PatientWhereInput = {
      hospitalId,
      ...(q.search
        ? {
            OR: [
              { fullName: { contains: q.search, mode: 'insensitive' } },
              { mrn: { contains: q.search, mode: 'insensitive' } },
              { mobile: { contains: q.search } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.patient.findMany({
        where,
        orderBy: { [q.sortBy ?? 'createdAt']: q.sortOrder },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.patient.count({ where }),
    ]);
    return {
      data: rows,
      meta: { page: q.page, pageSize: q.pageSize, total, totalPages: Math.ceil(total / q.pageSize) },
    };
  }

  async profile(hospitalId: string, patientId: string) {
    const patient = await this.prisma.patient.findFirst({
      where: { id: patientId, hospitalId },
      include: {
        admissions: { orderBy: { admittedAt: 'desc' }, take: 10, include: { doctor: { select: { id: true, fullName: true } }, dietitian: { select: { id: true, fullName: true } } } },
        assessments: { orderBy: { createdAt: 'desc' }, take: 5, include: { dietitian: { select: { fullName: true } } } },
        dietPlans: { orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, title: true, status: true, createdAt: true } },
      },
    });
    if (!patient) throw new NotFoundException('Patient not found');
    return patient;
  }

  async create(hospitalId: string, actorId: string, input: import('@nutricloud/shared').PatientCreateInput) {
    const count = await this.prisma.patient.count({ where: { hospitalId } });
    const mrn = `P-${String(count + 1).padStart(5, '0')}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
    const patient = await this.prisma.patient.create({
      data: {
        hospitalId,
        mrn,
        fullName: input.fullName,
        mobile: input.mobile,
        email: input.email ?? null,
        dateOfBirth: input.dateOfBirth,
        gender: input.gender,
        bloodGroup: input.bloodGroup ?? 'UNKNOWN',
        addressLine: input.addressLine ?? null,
        city: input.city ?? null,
        state: input.state ?? null,
        postalCode: input.postalCode ?? null,
        allergies: input.allergies ?? [],
        chronicConditions: input.chronicConditions ?? [],
        emergencyContactName: input.emergencyContactName ?? null,
        emergencyContactMobile: input.emergencyContactMobile ?? null,
        notes: input.notes ?? null,
        createdByUserId: actorId,
      },
    });
    await this.audit.log({
      hospitalId, actorUserId: actorId, action: 'patient.create', entity: 'patient', entityId: patient.id,
      patientId: patient.id, source: 'API', after: { mrn: patient.mrn, fullName: patient.fullName },
    });
    await this.realtime.emitToHospital(hospitalId, 'patient:created', {
      patient: { id: patient.id, mrn: patient.mrn, fullName: patient.fullName, bloodGroup: patient.bloodGroup },
    });
    await this.realtime.pushActivity(hospitalId, {
      kind: 'patient:created',
      text: `New patient registered: ${patient.fullName} (${patient.mrn})`,
      at: new Date().toISOString(),
    });
    return patient;
  }

  async update(hospitalId: string, actorId: string, patientId: string, input: Partial<import('@nutricloud/shared').PatientCreateInput>) {
    const existing = await this.prisma.patient.findFirst({ where: { id: patientId, hospitalId } });
    if (!existing) throw new NotFoundException('Patient not found');
    const patient = await this.prisma.patient.update({
      where: { id: patientId },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.mobile !== undefined ? { mobile: input.mobile } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.dateOfBirth !== undefined ? { dateOfBirth: input.dateOfBirth } : {}),
        ...(input.gender !== undefined ? { gender: input.gender } : {}),
        ...(input.bloodGroup !== undefined ? { bloodGroup: input.bloodGroup } : {}),
        ...(input.addressLine !== undefined ? { addressLine: input.addressLine } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.state !== undefined ? { state: input.state } : {}),
        ...(input.postalCode !== undefined ? { postalCode: input.postalCode } : {}),
        ...(input.allergies !== undefined ? { allergies: input.allergies } : {}),
        ...(input.chronicConditions !== undefined ? { chronicConditions: input.chronicConditions } : {}),
        ...(input.emergencyContactName !== undefined ? { emergencyContactName: input.emergencyContactName } : {}),
        ...(input.emergencyContactMobile !== undefined ? { emergencyContactMobile: input.emergencyContactMobile } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
    });
    await this.audit.log({
      hospitalId, actorUserId: actorId, action: 'patient.update', entity: 'patient', entityId: patientId,
      patientId, source: 'API', before: { fullName: existing.fullName, allergies: existing.allergies }, after: { fullName: patient.fullName, allergies: patient.allergies },
    });
    await this.realtime.emitToHospital(hospitalId, 'patient:updated', { patientId });
    return patient;
  }
}
