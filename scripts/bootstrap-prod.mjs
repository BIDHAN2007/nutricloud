/**
 * Production bootstrap — first hospital + first SUPER_ADMIN on a fresh DB.
 *
 * Why this exists: the demo seed creates demo hospitals/staff (never for prod),
 * and register-demo-user.mjs requires an existing hospital and no SUPER_ADMIN
 * support. On a brand-new production database there is no way to create the
 * first login. This script is that one-time keyhole, following seed
 * conventions exactly (argon2id hash, verified identity, tenant user row):
 *
 *   node scripts/bootstrap-prod.mjs <email> <password> \
 *            --name "Apollo Multispeciality" --code APOLLO-NGP \
 *            --city Nagpur --state Maharashtra --postal 440010 \
 *            --contact-email ops@hospital.in --contact-phone +919812345678
 *
 * Idempotent: safe to re-run (upserts by email / hospital code).
 * The password is hashed (argon2id) before touching the DB; it is never
 * logged or persisted in plaintext.
 */
import { prisma } from '../packages/database/dist/client.js';
import argon2 from 'argon2';

const args = process.argv.slice(2);
const email = args.find((a) => !a.startsWith('--'))?.trim().toLowerCase();
const password = args.filter((a) => !a.startsWith('--'))[1];

function opt(name) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

const name = opt('name');
const code = (opt('code') ?? '').toUpperCase();
const city = opt('city');
const state = opt('state');
const postal = opt('postal');
const contactEmail = opt('contact-email');
const contactPhone = opt('contact-phone');

const REQUIRED = { email, password, name, code, city, state, postal, contactEmail, contactPhone };
const missing = Object.entries(REQUIRED).filter(([, v]) => !v).map(([k]) => k);
if (missing.length) {
  console.error(
    'Usage: bootstrap-prod.mjs <email> <password> --name <hospital name> --code <CODE>' +
      ' --city <city> --state <state> --postal <postal> --contact-email <email> --contact-phone <phone>'
  );
  console.error(`Missing: ${missing.join(', ')}`);
  process.exit(1);
}
if (password.length < 10) {
  console.error('Refusing: super-admin password must be at least 10 characters.');
  process.exit(1);
}

async function main() {
  // 1) Hospital (upsert by code)
  const hospital = await prisma.hospital.upsert({
    where: { code },
    update: { isActive: true }, // re-run: keep hospital, never overwrite profile
    create: { name, code, addressLine: opt('address') ?? 'Registered address on file', city, state, postalCode: postal, contactEmail, contactPhone },
  });

  // 2) Identity with argon2id password hash (same params as auth)
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const identity = await prisma.authIdentity.upsert({
    where: { email },
    update: { passwordHash, emailVerifiedAt: new Date(), lockedUntil: null, failedLoginCount: 0 },
    create: { email, passwordHash, emailVerifiedAt: new Date() },
  });

  // 3) SUPER_ADMIN user row — hospitalId nullable, tenant staff directory
  const existing = await prisma.user.findFirst({ where: { authIdentityId: identity.id } });
  const user =
    existing ??
    (await prisma.user.create({
      data: {
        hospitalId: hospital.id,
        authIdentityId: identity.id,
        role: 'SUPER_ADMIN',
        fullName: opt('full-name') ?? name.replace(/^(.)/, (c) => c) + ' Administrator',
        designation: 'Platform Super Admin',
        employeeCode: `SA-${identity.id.slice(0, 8)}`,
      },
    }));

  console.log('Bootstrap complete:');
  console.log(`  hospital : ${hospital.name} (${hospital.code}) id=${hospital.id}`);
  console.log(`  superadmin: ${email} id=${user.id}`);
  console.log('Login: POST /api/v1/auth/login/password with this email + the password you chose.');
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error('bootstrap failed:', e.message);
  process.exit(1);
});
