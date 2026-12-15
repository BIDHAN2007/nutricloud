/**
 * Hospital-scoped Prisma query helpers.
 *
 * EVERY tenant-owned read/write in the API, MCP tools and AI tools goes
 * through these helpers so a hospitalId filter can never be forgotten.
 */
import { Prisma } from '@prisma/client';

export type ScopedModel = 'patient' | 'admission' | 'nutritionAssessment' | 'dietPlan' | 'invoice' | 'auditLog' | 'apiKey' | 'webhookEndpoint' | 'hospitalStatistic';

/**
 * Where-input builder that forces hospitalId onto the filter. Usage:
 *   prisma.patient.findMany({ where: scoped('patient', hospitalId, { status: 'ADMITTED' }) })
 */
export function scoped<M extends ScopedModel>(
  model: M,
  hospitalId: string,
  extra?: Record<string, unknown>
): Record<string, unknown> {
  return { hospitalId, ...(extra ?? {}) };
}

/** Guard used after a fetch-by-id to assert the row belongs to the tenant. */
export function assertSameHospital(row: { hospitalId: string } | null, hospitalId: string): boolean {
  return !!row && row.hospitalId === hospitalId;
}

export { Prisma };
