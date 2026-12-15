/** Auth unit tests (node:test): token sign/verify, argon2 hashing, OTP hashing, calculators. */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { verifyAccessToken, signAccessToken, sha256, generateRefreshToken, safeEqual } from '../dist/common/auth/token.js';
import { hashPassword, verifyPassword, hashOtp } from '../dist/common/auth/hashing.js';
import { calculateBmi, calculateRequirements, checkAllergyConflicts } from '@nutricloud/shared';

before(() => { process.env.ACCESS_TOKEN_SECRET ||= 'test-secret-test-secret-1234'; });

test('signs and verifies access tokens with claims', () => {
  const t = signAccessToken({ sub: 'u1', identity: 'i1', role: 'DOCTOR', hospitalId: 'h1', sessionId: 's1' }, process.env.ACCESS_TOKEN_SECRET!, 60);
  const v = verifyAccessToken(t);
  assert.equal(v.userId, 'u1');
  assert.equal(v.role, 'DOCTOR');
  assert.equal(v.hospitalId, 'h1');
});

test('rejects tampered tokens', () => {
  const t = signAccessToken({ sub: 'u1', identity: 'i1', role: 'DOCTOR', hospitalId: 'h1', sessionId: 's1' }, process.env.ACCESS_TOKEN_SECRET!, 60);
  assert.throws(() => verifyAccessToken(t.slice(0, -4) + 'AAAA'));
});

test('hashes passwords with argon2id (never plaintext)', async () => {
  const h = await hashPassword('ChangeMe#2024');
  assert.ok(h.startsWith('$argon2id$'));
  assert.equal(await verifyPassword(h, 'ChangeMe#2024'), true);
  assert.equal(await verifyPassword(h, 'wrong-pass-1'), false);
});

test('OTP hashes are deterministic, raw codes never equal', () => {
  assert.equal(hashOtp('123456'), hashOtp('123456'));
  assert.notEqual(hashOtp('123456'), '123456');
  assert.equal(safeEqual(sha256('a'), sha256('a')), true);
});

test('refresh tokens are random and hashed server-side', () => {
  const a = generateRefreshToken();
  const b = generateRefreshToken();
  assert.notEqual(a.raw, b.raw);
  assert.equal(a.hash, sha256(a.raw));
});

test('computes BMI and clinical requirements (ICMR-based)', () => {
  assert.ok(Math.abs(calculateBmi(74, 172) - 25.0) < 0.2);
  const r = calculateRequirements({ weightKg: 74, heightCm: 172, age: 67, gender: 'MALE', activityLevel: 'SEDENTARY', clinicalCondition: 'Type 2 Diabetes' });
  assert.ok(r.targetCaloriesKcal > 1200);
  assert.ok(r.proteinG > 40);
});

test('detects allergy conflicts across families', () => {
  const c = checkAllergyConflicts(['peanut', 'milk'], ['peanut butter toast', 'plain rice', 'paneer curry']);
  // 'peanut butter toast' matches BOTH peanut (direct) and milk (butter is in
  // the milk family); 'paneer curry' matches milk. Safety-first behavior.
  assert.deepEqual(
    c.map((x) => `${x.allergen}->${x.matchedFood}`).sort(),
    ['milk->paneer curry', 'milk->peanut butter toast', 'peanut->peanut butter toast'].sort()
  );
  // And no false positives on plain rice
  assert.ok(!c.some((x) => x.matchedFood === 'plain rice'));
});
