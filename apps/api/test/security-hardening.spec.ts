/**
 * V2.4 security-hardening unit tests (node:test — no DB required).
 * Covers: PHI redaction, webhook URL validator (SSRF), webhook secret
 * encryption (AES-256-GCM roundtrip + tamper detection), sanitizer.
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { redactToolResult, sanitizeError } from '../dist/modules/ai/ai-redaction.js';
import { WebhookUrlValidator } from '../dist/modules/webhooks/webhook-url.validator.js';
import { decryptWithKey, deriveKeyFrom, encryptWithKey } from '../dist/common/crypto/webhook-secret-crypto.js';
import { RedisService } from '../dist/infra/redis.service.js';

before(() => {
  process.env.WEBHOOK_ENCRYPTION_KEY ||= 'unit-test-webhook-encryption-key';
});

test('redactToolResult masks patient names, mobiles and emails', () => {
  const toolResult = {
    ok: true,
    data: {
      id: 'p-1',
      fullName: 'Ramesh Kumar',
      mrn: 'MRN-2211',
      mobile: '+91 98765 43210',
      email: 'ramesh.kumar@hospital.in',
      allergies: ['peanuts'],
      nested: [{ name: 'Suresh', contact: '9876543210' }],
    },
  };
  const red = redactToolResult(toolResult) as typeof toolResult;
  assert.equal(red.data.fullName, 'R••');
  assert.equal(red.data.mrn, 'M••');
  assert.ok(!red.data.mobile!.includes('98765'));
  assert.ok(red.data.email!.includes('••'));
  assert.equal(red.data.allergies[0], 'peanuts'); // clinical value retained
  assert.equal(red.data.nested[0].name, 'S••');
  assert.ok(!String(red.data.nested[0].contact).includes('9876543210'));
});

test('sanitizeError never leaks internals but preserves AI_UNAVAILABLE', () => {
  const safe = sanitizeError(new Error('AI_UNAVAILABLE: OPENAI_API_KEY not configured'));
  assert.equal(safe.code, 'AI_UNAVAILABLE');
  const generic = sanitizeError(new Error('connect ECONNREFUSED 10.0.0.5:5432 password=hunter2'));
  assert.equal(generic.code, 'AI_ERROR');
  assert.ok(!generic.message.includes('ECONNREFUSED'));
  assert.ok(!generic.message.includes('hunter2'));
});

const validator = new WebhookUrlValidator();

test('URL validator rejects private CIDR, loopback, metadata and literal IPs', () => {
  // these hostnames resolve privately/locally or are literals — all must fail.
  assert.equal(validator.isPrivateIp('10.1.2.3'), true);
  assert.equal(validator.isPrivateIp('127.0.0.1'), true);
  assert.equal(validator.isPrivateIp('169.254.169.254'), true);
  assert.equal(validator.isPrivateIp('192.168.1.1'), true);
  assert.equal(validator.isPrivateIp('172.20.0.9'), true);
  assert.equal(validator.isPrivateIp('100.64.0.1'), true);
  assert.equal(validator.isPrivateIp('0.0.0.0'), true);
  assert.equal(validator.isPrivateIp('::1'), true);
  assert.equal(validator.isPrivateIp('fe80::1'), true);
  assert.equal(validator.isPrivateIp('fc00::123'), true);
  assert.equal(validator.isPrivateIp('::ffff:127.0.0.1'), true);
  assert.equal(validator.isPrivateIp('::ffff:169.254.169.254'), true);
  // public addresses must pass
  assert.equal(validator.isPrivateIp('8.8.8.8'), false);
  assert.equal(validator.isPrivateIp('1.1.1.1'), false);
  assert.equal(validator.isPrivateIp('2606:4700::1111'), false);
});

test('URL validator rejects http, literals and localhost-style hosts', async () => {
  const r1 = await validator.validate('http://example.com/hook');
  assert.equal(r1.ok, false);
  const r2 = await validator.validate('https://127.0.0.1/hook');
  assert.equal(r2.ok, false);
  const r3 = await validator.validate('https://localhost/hook');
  assert.equal(r3.ok, false);
  const r4 = await validator.validate('https://api.internal/hook');
  assert.equal(r4.ok, false);
  const r5 = await validator.validate('not a url');
  assert.equal(r5.ok, false);
  // a real public https URL resolves and passes (network available here)
  const r6 = await validator.validate('https://example.com/hook');
  assert.equal(r6.ok, true);
});

test('webhook secret encryption roundtrips and detects tampering', () => {
  const secret = 'whsec_' + 'a'.repeat(48);
  const key = deriveKeyFrom('unit-test-webhook-encryption-key');
  const blob = encryptWithKey(secret, key);
  assert.notEqual(blob, secret);
  assert.ok(!blob.includes(secret));
  const back = decryptWithKey(blob, key);
  assert.equal(back, secret);
  // tampered ciphertext must throw (GCM auth), not silently decrypt
  const raw = Buffer.from(blob, 'base64');
  raw[raw.length - 1] ^= 0xff;
  assert.throws(() => decryptWithKey(raw.toString('base64'), key));
});

test('RedisService memory mode supports ping, cache, hit counters, and session revocation sets', async () => {
  const redis = new RedisService('redis://127.0.0.1:6379', 'memory');
  assert.equal(redis.isMemoryMode, true);
  assert.equal(await redis.connection.ping(), 'PONG');

  await redis.cacheSet('k1', { ok: true }, 60);
  assert.deepEqual(await redis.cacheGet<{ ok: boolean }>('k1'), { ok: true });

  assert.equal(await redis.hit('rl:test', 60), 1);
  assert.equal(await redis.hit('rl:test', 60), 2);

  await redis.connection.sadd('nc:revoked_sessions', 'sess-1');
  assert.equal(await redis.connection.sismember('nc:revoked_sessions', 'sess-1'), 1);
  assert.equal(await redis.connection.sismember('nc:revoked_sessions', 'sess-2'), 0);

  await redis.onModuleDestroy();
});
