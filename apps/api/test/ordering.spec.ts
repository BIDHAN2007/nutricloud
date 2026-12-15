/**
 * Cloud-kitchen ordering suite (node:test + supertest + real PG + Redis).
 * Covers: menu reads per diet type, tenant isolation on menu & orders,
 * server-side pricing (client never controls totals), the status state
 * machine, and RBAC (who may update status / place orders).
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
let tokenA: string; // Apollo admin
let tokenDietA: string; // Apollo dietitian (order:create)
let tokenB: string; // Fortis admin

before(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = mod.createNestApplication();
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
  setTimeout(() => process.exit(0), 500).unref();
});

async function login(email: string): Promise<string> {
  const r = await request(app.getHttpServer()).post('/api/v1/auth/login/password').send({ email, password: 'ChangeMe#2024' });
  return r.body.data.accessToken as string;
}

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

test('setup: three principals', async () => {
  tokenA = await login('admin.apollo@nutricloud.example.in');
  tokenDietA = await login('sharma.r@nutricloud.example.in');
  tokenB = await login('admin.fortis@nutricloud.example.in');
  assert.ok(tokenA && tokenDietA && tokenB);
});

test('menu returns items for the tenant, filterable by diet type', async () => {
  const r = await request(app.getHttpServer()).get('/api/v1/ordering/menu').set(auth(tokenA)).expect(200);
  assert.ok(r.body.success);
  const all = r.body.data as { id: string; dietType: string; name: string }[];
  assert.ok(all.length >= 18, 'seeded menu present');
  const types = new Set(all.map((m) => m.dietType));
  for (const t of ['NORMAL', 'LIQUID', 'BLAND', 'THERAPEUTIC', 'SPECIAL']) assert.ok(types.has(t), `type ${t} present`);

  const bland = await request(app.getHttpServer()).get('/api/v1/ordering/menu?dietType=BLAND').set(auth(tokenA)).expect(200);
  assert.ok((bland.body.data as { dietType: string }[]).every((m) => m.dietType === 'BLAND'));
});

test('menu is tenant-isolated: Apollo cannot see Fortis items and vice versa', async () => {
  const a = await request(app.getHttpServer()).get('/api/v1/ordering/menu').set(auth(tokenA)).expect(200);
  const b = await request(app.getHttpServer()).get('/api/v1/ordering/menu').set(auth(tokenB)).expect(200);
  const idsA = new Set((a.body.data as { id: string }[]).map((m) => m.id));
  const idsB = new Set((b.body.data as { id: string }[]).map((m) => m.id));
  for (const id of idsB) assert.ok(!idsA.has(id), 'no overlap between hospitals');
  assert.equal(idsA.size, a.body.data.length);
});

test('place order: server computes totals; quantities drive everything', async () => {
  const menu = (await request(app.getHttpServer()).get('/api/v1/ordering/menu?dietType=BLAND').set(auth(tokenA)).expect(200)).body.data as { id: string; name: string; priceInr: string; caloriesKcal: number; proteinG: number }[];
  const khichdi = menu.find((m) => m.name.includes('Khichdi')) ?? menu[0];
  const soupMenu = (await request(app.getHttpServer()).get('/api/v1/ordering/menu?dietType=LIQUID').set(auth(tokenA)).expect(200)).body.data as { id: string; name: string; priceInr: string }[];
  const soup = soupMenu[0];

  const patients = (await request(app.getHttpServer()).get('/api/v1/patients?pageSize=5').set(auth(tokenA)).expect(200)).body.data as { id: string }[];
  const patient = patients[0];
  (globalThis as Record<string, unknown>)['__testPatientA'] = patient.id;

  const r = await request(app.getHttpServer())
    .post('/api/v1/ordering/orders')
    .set(auth(tokenDietA))
    .send({
      patientId: patient.id,
      items: [
        { menuItemId: khichdi.id, quantity: 2 },
        { menuItemId: soup.id, quantity: 1 },
      ],
      paymentMethod: 'UPI',
      wardRoom: 'Test Ward 9',
      bedNumber: 'T-01',
      notes: 'test order',
    })
    .expect(201);

  const o = r.body.data as {
    id: string; status: string; itemTotalInr: string; deliveryInr: string; taxInr: string; grandTotalInr: string;
    paymentStatus: string; items: { quantity: number; caloriesKcal: number; proteinG: number }[];
  };
  const itemTotal = 2 * Number(khichdi.priceInr) + Number(soup.priceInr);
  const expectedDelivery = itemTotal > 199 ? 0 : 20;
  const expectedTax = Math.round(itemTotal * 0.05 * 100) / 100;
  assert.equal(Number(o.itemTotalInr), itemTotal);
  assert.equal(Number(o.deliveryInr), expectedDelivery);
  assert.equal(Number(o.taxInr), expectedTax);
  assert.equal(Number(o.grandTotalInr), Math.round((itemTotal + expectedDelivery + expectedTax) * 100) / 100);
  assert.equal(o.status, 'PLACED');
  assert.equal(o.paymentStatus, 'PAID'); // UPI = paid up front
  // per-line nutrition snapshots scale with quantity
  assert.equal(o.items.find((i) => i.quantity === 2)?.caloriesKcal, khichdi.caloriesKcal * 2);
  // keep id for later tests
  (globalThis as Record<string, unknown>)['__testOrderId'] = o.id;
});

test('rejects cross-hospital patient on order placement', async () => {
  // Apollo patient + Fortis menu + Fortis admin -> the patient lookup must fail.
  // (A matching pair would be a normal Fortis order; the mismatch is the attack.)
  const patientA = (globalThis as Record<string, unknown>)['__testPatientA'] as string;
  const bMenu = (await request(app.getHttpServer()).get('/api/v1/ordering/menu').set(auth(tokenB)).expect(200)).body.data as { id: string }[];
  const r = await request(app.getHttpServer())
    .post('/api/v1/ordering/orders')
    .set(auth(tokenB))
    .send({ patientId: patientA, items: [{ menuItemId: bMenu[0].id, quantity: 1 }], wardRoom: 'X' })
    .expect(400);
  assert.equal(r.body.error.code, 'VALIDATION');
});

test('status machine: skips are rejected, valid transitions land in audit', async () => {
  const orderId = (globalThis as Record<string, unknown>)['__testOrderId'] as string;
  assert.ok(orderId);

  // PLACED -> SERVED must be rejected
  const bad = await request(app.getHttpServer()).patch(`/api/v1/ordering/orders/${orderId}/status`).set(auth(tokenA)).send({ status: 'SERVED' }).expect(400);
  assert.equal(bad.body.error.code, 'CONFLICT');

  // PLACED -> PREPARING -> READY -> SERVED
  for (const s of ['PREPARING', 'READY', 'SERVED']) {
    const r = await request(app.getHttpServer()).patch(`/api/v1/ordering/orders/${orderId}/status`).set(auth(tokenA)).send({ status: s }).expect(200);
    assert.equal(r.body.data.status, s);
  }

  // SERVED is terminal
  const done = await request(app.getHttpServer()).patch(`/api/v1/ordering/orders/${orderId}/status`).set(auth(tokenA)).send({ status: 'CANCELLED' }).expect(400);
  assert.equal(done.body.error.code, 'CONFLICT');
});

test('RBAC: dietitian can place but not update status; admin can do both', async () => {
  const orderId = (globalThis as Record<string, unknown>)['__testOrderId'] as string;
  const forbidden = await request(app.getHttpServer()).patch(`/api/v1/ordering/orders/${orderId}/status`).set(auth(tokenDietA)).send({ status: 'PREPARING' }).expect(403);
  assert.ok(forbidden.body.error);
});

test('order detail is tenant-scoped', async () => {
  const orderId = (globalThis as Record<string, unknown>)['__testOrderId'] as string;
  // Fortis admin asks for an Apollo order -> 404 (not leaked)
  const r = await request(app.getHttpServer()).get(`/api/v1/ordering/orders/${orderId}`).set(auth(tokenB)).expect(404);
  assert.ok(r.body.error);
  const ok = await request(app.getHttpServer()).get(`/api/v1/ordering/orders/${orderId}`).set(auth(tokenA)).expect(200);
  assert.equal(ok.body.data.id, orderId);
});

test('order list supports status filter and pagination meta', async () => {
  const r = await request(app.getHttpServer()).get('/api/v1/ordering/orders?status=SERVED&pageSize=10').set(auth(tokenA)).expect(200);
  assert.ok(r.body.success);
  const rows = r.body.data as { status: string }[];
  assert.ok(rows.every((o) => o.status === 'SERVED'));
  assert.ok(typeof r.body.meta.total === 'number');
});
