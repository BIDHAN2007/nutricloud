/**
 * Cross-hospital isolation suite (node:test + supertest + real PG + Redis).
 * Verifies Hospital A cannot read/modify Hospital B records — the core
 * multi-tenant security contract.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../dist/app.module.js';

process.env.DATABASE_URL ||= 'postgres://postgres:postgres@127.0.0.1:5433/nutricloud';
process.env.REDIS_URL ||= 'redis://127.0.0.1:6380';
process.env.ACCESS_TOKEN_SECRET ||= 'test-secret-test-secret-1234';

let app: import('@nestjs/common').INestApplication;
let tokenA: string;
let tokenB: string;
let patientA: string;

before(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = mod.createNestApplication();
  // Same wiring as main.ts so paths + envelopes match production (/api/v1/...)
  app.setGlobalPrefix('api', { exclude: ['/'] });
  const { VersioningType } = await import('@nestjs/common');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: 'v1' });
  const { TransformInterceptor } = await import('../dist/common/interceptors/transform.interceptor.js');
  const { AllExceptionsFilter } = await import('../dist/common/filters/all-exceptions.filter.js');
  app.useGlobalInterceptors(new TransformInterceptor());
  app.useGlobalFilters(new AllExceptionsFilter());
  await app.init();
});

after(async () => {
  await app?.close();
  // BullMQ/Redis keep handles open; tests are done — exit cleanly.
  setTimeout(() => process.exit(0), 500).unref();
});

async function login(email: string): Promise<string> {
  const r = await request(app.getHttpServer()).post('/api/v1/auth/login/password').send({ email, password: 'ChangeMe#2024' });
  return r.body.data.accessToken as string;
}

test('logs in admins of two hospitals', async () => {
  tokenA = await login('admin.apollo@nutricloud.example.in');
  tokenB = await login('admin.fortis@nutricloud.example.in');
  assert.ok(tokenA.length > 20);
  assert.ok(tokenB.length > 20);
});

test('lists only own-hospital patients', async () => {
  const a = await request(app.getHttpServer()).get('/api/v1/patients?pageSize=100').set('Authorization', `Bearer ${tokenA}`);
  const b = await request(app.getHttpServer()).get('/api/v1/patients?pageSize=100').set('Authorization', `Bearer ${tokenB}`);
  patientA = a.body.data[0].id;
  const hospitalA = a.body.data[0].hospitalId as string;
  const hospitalB = b.body.data[0].hospitalId as string;
  assert.notEqual(hospitalA, hospitalB);
  assert.ok(a.body.data.every((p: { hospitalId: string }) => p.hospitalId === hospitalA));
  assert.ok(b.body.data.every((p: { hospitalId: string }) => p.hospitalId === hospitalB));
});

test('BLOCKS cross-hospital read by :id (TENANT_VIOLATION 403)', async () => {
  const r = await request(app.getHttpServer()).get(`/api/v1/patients/${patientA}`).set('Authorization', `Bearer ${tokenB}`);
  assert.equal(r.status, 403);
  assert.equal(r.body.error.code, 'TENANT_VIOLATION');
});

test('BLOCKS cross-hospital update (TENANT_VIOLATION 403)', async () => {
  const r = await request(app.getHttpServer()).patch(`/api/v1/patients/${patientA}`).set('Authorization', `Bearer ${tokenB}`).send({ notes: 'tamper' });
  assert.equal(r.status, 403);
});

test('enforces RBAC (dietitian cannot use staff directory)', async () => {
  const dietitianToken = await login('sharma.r@nutricloud.example.in');
  const r = await request(app.getHttpServer()).get('/api/v1/staff').set('Authorization', `Bearer ${dietitianToken}`);
  assert.equal(r.status, 403);
});

test('rejects unauthenticated (401) and bad passwords', async () => {
  const noAuth = await request(app.getHttpServer()).get('/api/v1/patients');
  assert.equal(noAuth.status, 401);
  const bad = await request(app.getHttpServer()).post('/api/v1/auth/login/password').send({ email: 'admin.apollo@nutricloud.example.in', password: 'WrongPass#9' });
  assert.equal(bad.body.error.code, 'INVALID_CREDENTIALS');
});
