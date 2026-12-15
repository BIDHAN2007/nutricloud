/** MCP/AI shared tool-layer tests (node:test): permission gate, confirmation, tenant scope. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setToolDeps, executeTool, toolsForRole } from '@nutricloud/mcp-tools';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

before(async () => {
  process.env.DATABASE_URL ||= 'postgres://postgres:postgres@127.0.0.1:5433/nutricloud';
  setToolDeps({ prisma, audit: async () => undefined });
});
after(async () => { await prisma.$disconnect(); });

const ctxDietitian = { userId: 't-d', hospitalId: '00000000-0000-4000-8000-0000000000dd', role: 'DIETITIAN', source: 'MCP' as const, permissions: [] };

test('filters tool visibility by role', () => {
  const dietitian = toolsForRole('DIETITIAN').map((t) => t.name);
  assert.ok(dietitian.includes('search_patients'));
  assert.ok(dietitian.includes('generate_diet_plan_draft'));
  assert.ok(!dietitian.includes('assign_doctor'));
  const doctor = toolsForRole('DOCTOR').map((t) => t.name);
  assert.ok(doctor.includes('get_pending_approvals'));
});

test('pure calculators work for any role', async () => {
  const r = await executeTool('calculate_bmi', { weightKg: 70, heightCm: 175 }, ctxDietitian);
  assert.equal(r.ok, true);
});

test('validation errors are structured', async () => {
  const r = await executeTool('calculate_bmi', { weightKg: -5, heightCm: 175 }, ctxDietitian);
  assert.equal(r.ok, false);
  assert.equal(r.error?.code, 'VALIDATION');
});

test('consequential writes demand confirmation (RBAC first, then confirm-gate)', async () => {
  // Dietitian lacks patient:create -> FORBIDDEN (correct RBAC)
  const asDietitian = await executeTool('register_patient', { fullName: 'Test MCP', mobile: '9812345679', dateOfBirth: '1990-01-01', gender: 'MALE' }, ctxDietitian);
  assert.equal(asDietitian.ok, false);
  assert.equal(asDietitian.error?.code, 'FORBIDDEN');
  // Admin has patient:create but must still confirm
  const ctxAdmin = { ...ctxDietitian, role: 'HOSPITAL_ADMIN', userId: 't-admin' };
  const asAdmin = await executeTool('register_patient', { fullName: 'Test MCP', mobile: '9812345679', dateOfBirth: '1990-01-01', gender: 'MALE' }, ctxAdmin);
  assert.equal(asAdmin.ok, false);
  assert.equal(asAdmin.error?.code, 'CONFIRMATION_REQUIRED');
});

test('permission gate rejects unlicensed tools for role', async () => {
  const r = await executeTool('assign_doctor', { admissionId: '00000000-0000-4000-8000-000000000001', doctorId: '00000000-0000-4000-8000-0000000000dd' }, ctxDietitian, { confirmed: true });
  assert.equal(r.ok, false);
  assert.equal(r.error?.code, 'FORBIDDEN');
});
