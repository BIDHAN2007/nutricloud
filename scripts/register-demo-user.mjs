/**
 * Registers a staff member on the demo stack (idempotent).
 *
 * Purpose: on this sandbox the seeded login emails are fixed; a new person
 * (e.g. the project owner) has no auth_identities row, so password/OTP login
 * honestly returns INVALID_CREDENTIALS. This script registers their real
 * email as a HOSPITAL_ADMIN on a demo hospital, following the exact seed
 * conventions: argon2id hash, verified identity, hospital-scoped user row.
 *
 * Usage:
 *   node scripts/register-demo-user.mjs <email> [hospitalCode] [role] [password]
 *   node scripts/register-demo-user.mjs soumyanayak9444@gmail.com APOLLO-NGP HOSPITAL_ADMIN 'ChangeMe#2024'
 *
 * Env (defaults match .env.dev-local): DATABASE_URL
 */
import { prisma } from '../packages/database/dist/client.js';
import argon2 from 'argon2';

const email = (process.argv[2] ?? '').trim().toLowerCase();
const hospitalCode = process.argv[3] ?? 'APOLLO-NGP';
const role = process.argv[4] ?? 'HOSPITAL_ADMIN';
const password = process.argv[5] ?? 'ChangeMe#2024';

if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Usage: register-demo-user.mjs <email> [hospitalCode] [role] [password]');
  process.exit(1);
}

const ROLES = ['DOCTOR', 'DIETITIAN', 'RECEPTIONIST', 'NURSE', 'ACCOUNTANT', 'HOSPITAL_ADMIN'];
if (!ROLES.includes(role)) {
  console.error(`Invalid role '${role}'. Valid: ${ROLES.join(', ')}`);
  process.exit(1);
}

const hospital = await prisma.hospital.findUnique({ where: { code: hospitalCode } });
if (!hospital) {
  console.error(`Hospital code '${hospitalCode}' not found. Try APOLLO-NGP or FORTIS-MUM.`);
  process.exit(1);
}

// 1) auth identity (verified email + argon2id password) — idempotent
const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
const identity = await prisma.authIdentity.upsert({
  where: { email },
  update: { passwordHash, passwordSetAt: new Date(), emailVerifiedAt: new Date() },
  create: { email, passwordHash, passwordSetAt: new Date(), emailVerifiedAt: new Date() },
});

// 2) hospital-scoped staff row — idempotent
const employeeCode = `DEMO-${role.slice(0, 3)}-${identity.id.slice(0, 8)}`;
const fullName = process.argv[6] ?? email.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
let user = await prisma.user.findFirst({ where: { hospitalId: hospital.id, authIdentityId: identity.id } });
if (!user) {
  user = await prisma.user.create({
    data: {
      hospitalId: hospital.id,
      authIdentityId: identity.id,
      role,
      fullName,
      designation: role === 'HOSPITAL_ADMIN' ? 'Administrator' : 'Clinical Staff',
      department: 'Administration',
      employeeCode,
    },
  });
}

console.log('Registered on demo stack:');
console.log('  hospital :', hospital.name, `(${hospital.code})`);
console.log('  identity :', identity.email, '· verified · argon2id password set');
console.log('  staff    :', user.fullName, `· ${user.role} · ${user.employeeCode}`);
console.log(`  login    : ${identity.email} / ${password}`);
process.exit(0);
