/**
 * Deterministic seed for local/dev/staging.
 * Idempotent: safe to re-run; upserts by natural keys.
 * NEVER seed real credentials — passwords here are argon2 hashes of the
 * documented demo passwords, and the demo env var must be explicitly set.
 */
import { PrismaClient } from '@prisma/client';
import { calculateBmi, calculateRequirements } from '@nutricloud/shared';
import { hashPassword } from '../util/hash.js';

const prisma = new PrismaClient();

// Demo password for ALL seeded users: ChangeMe#2024 (documented in README).
// argon2id hash generated via src/util/hash.ts
const DEMO_PASSWORD_HASH = process.env.SEED_DEMO_PASSWORD_HASH ?? '';

async function upsertHospital(data: { code: string; name: string; city: string; state: string }) {
  return prisma.hospital.upsert({
    where: { code: data.code },
    update: {},
    create: {
      name: data.name,
      code: data.code,
      addressLine: `${data.code} Campus, 21 Health Avenue`,
      city: data.city,
      state: data.state,
      postalCode: '400001',
      contactEmail: `contact@${data.code.toLowerCase()}.example.in`,
      contactPhone: '9820011111',
      subscriptionPlan: 'PROFESSIONAL',
    },
  });
}

async function upsertIdentity(opts: { email?: string; mobile?: string; password?: string; verified?: boolean }) {
  const where = opts.email ? { email: opts.email } : { mobile: opts.mobile! };
  const identity = await prisma.authIdentity.upsert({
    where,
    update: {},
    create: {
      ...where,
      ...(opts.verified ? { emailVerifiedAt: new Date(), mobileVerifiedAt: new Date() } : {}),
    },
  });
  if (opts.password && !identity.passwordHash) {
    await prisma.authIdentity.update({ where: { id: identity.id }, data: { passwordHash: opts.password, passwordSetAt: new Date() } });
  }
  return prisma.authIdentity.findUniqueOrThrow({ where: { id: identity.id } });
}

async function upsertUser(opts: {
  hospitalId: string;
  identityId: string;
  role: string;
  fullName: string;
  designation?: string;
  department?: string;
  employeeCode: string;
}) {
  const existing = await prisma.user.findFirst({
    where: { hospitalId: opts.hospitalId, authIdentityId: opts.identityId, role: opts.role },
  });
  if (existing) return existing;
  return prisma.user.create({
    data: {
      hospitalId: opts.hospitalId,
      authIdentityId: opts.identityId,
      role: opts.role,
      fullName: opts.fullName,
      designation: opts.designation,
      department: opts.department,
      employeeCode: opts.employeeCode,
    },
  });
}

async function main() {
  if (!DEMO_PASSWORD_HASH) {
    throw new Error(
      'SEED_DEMO_PASSWORD_HASH must be set (argon2 hash of the demo password). See README Security section. Never seed plaintext passwords.'
    );
  }

  console.log('Seeding hospitals...');
  const apollo = await upsertHospital({ code: 'APOLLO-NGP', name: 'Apollo Nagpur Multispeciality', city: 'Nagpur', state: 'Maharashtra' });
  const fortis = await upsertHospital({ code: 'FORTIS-MUM', name: 'Fortis Mumbai Healthcare', city: 'Mumbai', state: 'Maharashtra' });

  console.log('Seeding staff identities + users...');
  // Hospital A (Apollo Nagpur) staff
  const adminA = await upsertIdentity({ email: 'admin.apollo@nutricloud.example.in', password: DEMO_PASSWORD_HASH, verified: true });
  const docA1 = await upsertIdentity({ email: 'mehta.s@nutricloud.example.in', mobile: '9811111111', password: DEMO_PASSWORD_HASH, verified: true });
  const dietA1 = await upsertIdentity({ email: 'sharma.r@nutricloud.example.in', mobile: '9811111112', password: DEMO_PASSWORD_HASH, verified: true });
  const recA = await upsertIdentity({ email: 'patel.v@nutricloud.example.in', password: DEMO_PASSWORD_HASH, verified: true });
  const dietA2 = await upsertIdentity({ email: 'iyengar.l@nutricloud.example.in', password: DEMO_PASSWORD_HASH, verified: true });
  const docA2 = await upsertIdentity({ email: 'rao.k@nutricloud.example.in', password: DEMO_PASSWORD_HASH, verified: true });

  await upsertUser({ hospitalId: apollo.id, identityId: adminA.id, role: 'HOSPITAL_ADMIN', fullName: 'Anita Deshpande', designation: 'Chief Administrator', employeeCode: 'APL-ADM-001' });
  await upsertUser({ hospitalId: apollo.id, identityId: docA1.id, role: 'DOCTOR', fullName: 'Dr. Sanjay Mehta', designation: 'MD, Internal Medicine', department: 'Internal Medicine', employeeCode: 'APL-DOC-101' });
  await upsertUser({ hospitalId: apollo.id, identityId: docA2.id, role: 'DOCTOR', fullName: 'Dr. Kavita Rao', designation: 'MS, General Surgery', department: 'General Surgery', employeeCode: 'APL-DOC-102' });
  await upsertUser({ hospitalId: apollo.id, identityId: dietA1.id, role: 'DIETITIAN', fullName: 'Ritu Sharma', designation: 'RD, PGD Clinical Nutrition', department: 'Clinical Nutrition', employeeCode: 'APL-DIT-201' });
  await upsertUser({ hospitalId: apollo.id, identityId: dietA2.id, role: 'DIETITIAN', fullName: 'Lakshmi Iyengar', designation: 'RD, Renal Nutrition', department: 'Clinical Nutrition', employeeCode: 'APL-DIT-202' });
  await upsertUser({ hospitalId: apollo.id, identityId: recA.id, role: 'RECEPTIONIST', fullName: 'Vikram Patel', designation: 'Front Desk', employeeCode: 'APL-REC-301' });

  // Hospital B (Fortis Mumbai) staff — used for tenant isolation tests
  const adminB = await upsertIdentity({ email: 'admin.fortis@nutricloud.example.in', password: DEMO_PASSWORD_HASH, verified: true });
  const docB1 = await upsertIdentity({ email: 'kapoor.n@nutricloud.example.in', password: DEMO_PASSWORD_HASH, verified: true });
  const dietB1 = await upsertIdentity({ email: 'bose.a@nutricloud.example.in', password: DEMO_PASSWORD_HASH, verified: true });
  await upsertUser({ hospitalId: fortis.id, identityId: adminB.id, role: 'HOSPITAL_ADMIN', fullName: 'Rajesh Malhotra', designation: 'Chief Administrator', employeeCode: 'FRT-ADM-001' });
  await upsertUser({ hospitalId: fortis.id, identityId: docB1.id, role: 'DOCTOR', fullName: 'Dr. Neha Kapoor', designation: 'MD, Endocrinology', department: 'Endocrinology', employeeCode: 'FRT-DOC-101' });
  await upsertUser({ hospitalId: fortis.id, identityId: dietB1.id, role: 'DIETITIAN', fullName: 'Aparna Bose', designation: 'RD, Diabetes Nutrition', department: 'Clinical Nutrition', employeeCode: 'FRT-DIT-201' });

  console.log('Seeding patients...');
  const patientsA = [
    { mrn: 'APL-P-0001', fullName: 'Ramesh Gupta', mobile: '9822000001', gender: 'MALE', dob: '1959-04-12', blood: 'B+', allergies: ['peanut'], chronic: ['Type 2 Diabetes', 'Hypertension'], city: 'Nagpur' },
    { mrn: 'APL-P-0002', fullName: 'Sunita Wagh', mobile: '9822000002', gender: 'FEMALE', dob: '1974-08-03', blood: 'O+', allergies: [], chronic: ['Hypothyroidism'], city: 'Nagpur' },
    { mrn: 'APL-P-0003', fullName: 'Arun Kalambe', mobile: '9822000003', gender: 'MALE', dob: '1966-01-22', blood: 'A-', allergies: ['milk'], chronic: ['CKD Stage 3'], city: 'Nagpur' },
    { mrn: 'APL-P-0004', fullName: 'Pooja Deshmukh', mobile: '9822000004', gender: 'FEMALE', dob: '1990-11-15', blood: 'AB+', allergies: [], chronic: [], city: 'Nagpur' },
    { mrn: 'APL-P-0005', fullName: 'Mohammed Sheikh', mobile: '9822000005', gender: 'MALE', dob: '1982-06-30', blood: 'B-', allergies: ['egg'], chronic: ['Asthma'], city: 'Nagpur' },
  ];
  for (const p of patientsA) {
    await prisma.patient.upsert({
      where: { hospitalId_mrn: { hospitalId: apollo.id, mrn: p.mrn } },
      update: {},
      create: {
        hospitalId: apollo.id,
        mrn: p.mrn,
        fullName: p.fullName,
        mobile: p.mobile,
        dateOfBirth: new Date(p.dob),
        gender: p.gender,
        bloodGroup: p.blood,
        allergies: p.allergies,
        chronicConditions: p.chronic,
        city: p.city,
        state: 'Maharashtra',
        postalCode: '440001',
        addressLine: 'Residence address on file',
        emergencyContactName: 'Next of kin (on file)',
        emergencyContactMobile: '9822999901',
      },
    });
  }
  const patientB1 = await prisma.patient.upsert({
    where: { hospitalId_mrn: { hospitalId: fortis.id, mrn: 'FRT-P-0001' } },
    update: {},
    create: {
      hospitalId: fortis.id, mrn: 'FRT-P-0001', fullName: 'Dinesh Jain', mobile: '9833000001', dateOfBirth: new Date('1968-03-09'),
      gender: 'MALE', bloodGroup: 'O+', allergies: [], chronicConditions: ['Type 2 Diabetes'], city: 'Mumbai', state: 'Maharashtra', postalCode: '400001',
    },
  });
  await prisma.patient.upsert({
    where: { hospitalId_mrn: { hospitalId: fortis.id, mrn: 'FRT-P-0002' } },
    update: {},
    create: {
      hospitalId: fortis.id, mrn: 'FRT-P-0002', fullName: 'Farida Merchant', mobile: '9833000002', dateOfBirth: new Date('1957-12-01'),
      gender: 'FEMALE', bloodGroup: 'A+', allergies: ['gluten'], chronicConditions: ['Coronary Artery Disease'], city: 'Mumbai', state: 'Maharashtra', postalCode: '400001',
    },
  });

  console.log('Seeding admissions...');
  const usersA = await prisma.user.findMany({ where: { hospitalId: apollo.id } });
  const doc1 = usersA.find((u) => u.employeeCode === 'APL-DOC-101')!;
  const diet1 = usersA.find((u) => u.employeeCode === 'APL-DIT-201')!;
  const pat1 = await prisma.patient.findUniqueOrThrow({ where: { hospitalId_mrn: { hospitalId: apollo.id, mrn: 'APL-P-0001' } } });
  const pat2 = await prisma.patient.findUniqueOrThrow({ where: { hospitalId_mrn: { hospitalId: apollo.id, mrn: 'APL-P-0002' } } });
  const pat3 = await prisma.patient.findUniqueOrThrow({ where: { hospitalId_mrn: { hospitalId: apollo.id, mrn: 'APL-P-0003' } } });

  await prisma.admission.upsert({
    where: { id: '00000000-0000-4000-8000-000000000001' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000001', hospitalId: apollo.id, patientId: pat1.id, doctorId: doc1.id, dietitianId: diet1.id,
      reason: 'Poor glycemic control; needs inpatient stabilization', wardType: 'GENERAL', bedNumber: 'G-12', status: 'ADMITTED',
      admittingDoctorNotes: 'Fasting glucose 220 mg/dL on admission. Endocrine review done.',
    },
  });
  await prisma.admission.upsert({
    where: { id: '00000000-0000-4000-8000-000000000002' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000002', hospitalId: apollo.id, patientId: pat2.id, doctorId: doc1.id,
      reason: 'Elective workup for fatigue and weight gain', wardType: 'SEMI_PRIVATE', bedNumber: 'SP-4', status: 'DISCHARGED', dischargedAt: new Date('2026-12-01'),
    },
  });
  await prisma.admission.upsert({
    where: { id: '00000000-0000-4000-8000-000000000003' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000003', hospitalId: apollo.id, patientId: pat3.id, dietitianId: diet1.id,
      reason: 'CKD stage 3 — dietary counseling and renal diet planning', wardType: 'PRIVATE', bedNumber: 'P-9', status: 'ADMITTED',
    },
  });

  console.log('Seeding nutrition assessment + diet plans...');
  const req1 = calculateRequirements({ weightKg: 74, heightCm: 172, age: 67, gender: 'MALE', activityLevel: 'SEDENTARY', clinicalCondition: 'Type 2 Diabetes with poor control' });
  const assessment1 = await prisma.nutritionAssessment.upsert({
    where: { id: '00000000-0000-4000-8000-000000000011' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000011', hospitalId: apollo.id, patientId: pat1.id,
      admissionId: '00000000-0000-4000-8000-000000000001', dietitianId: diet1.id,
      weightKg: 74, heightCm: 172, bmi: calculateBmi(74, 172), activityLevel: 'SEDENTARY',
      clinicalCondition: 'Type 2 Diabetes with poor control', dietType: 'DIABETIC', allergyNotes: ['peanut'],
      calculatedRequirements: req1 as unknown as import('@prisma/client').Prisma.InputJsonValue,
    },
  });
  await prisma.dietPlan.upsert({
    where: { id: '00000000-0000-4000-8000-000000000021' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000021', hospitalId: apollo.id, patientId: pat1.id,
      admissionId: '00000000-0000-4000-8000-000000000001', assessmentId: assessment1.id, authorId: diet1.id,
      title: 'Diabetic stabilization diet — Day 1-3', targetCaloriesKcal: 1800, proteinG: 90, carbsG: 200, fatsG: 60, dietType: 'DIABETIC',
      meals: [
        { time: '07:30', foodItems: ['2 methi thepla (whole wheat)', '1 cup karela sabzi', '1 cup sugar-free tea'], caloriesKcal: 380 },
        { time: '10:30', foodItems: ['1 small apple', '5 almonds'], caloriesKcal: 150 },
        { time: '13:00', foodItems: ['2 roti', '1 cup lauki sabzi', '1 cup dal', 'salad'], caloriesKcal: 520 },
        { time: '16:30', foodItems: ['1 cup sprouts salad'], caloriesKcal: 120 },
        { time: '19:30', foodItems: ['1.5 roti', '1 cup palak paneer (low oil)', '1 cup dal'], caloriesKcal: 480 },
        { time: '21:30', foodItems: ['1 cup warm milk (toned)'], caloriesKcal: 100 },
      ],
      specialInstructions: 'Split carbohydrate intake evenly. No fruit juice. Peanut allergy — avoid all peanut products.',
      status: 'APPROVED', reviewedAt: new Date(), aiAssisted: false,
    },
  });
  // A pending plan for approval workflow demos
  await prisma.dietPlan.upsert({
    where: { id: '00000000-0000-4000-8000-000000000022' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000022', hospitalId: apollo.id, patientId: pat3.id,
      admissionId: '00000000-0000-4000-8000-000000000003', authorId: diet1.id,
      title: 'Renal-friendly low potassium diet (draft)', targetCaloriesKcal: 1600, proteinG: 55, dietType: 'RENAL',
      meals: [
        { time: '08:00', foodItems: ['1 cup rice flakes upma (leached vegetables)'], caloriesKcal: 300 },
        { time: '13:00', foodItems: ['1.5 cup boiled rice', '1 cup low-potassium sabzi', '30g paneer'], caloriesKcal: 520 },
        { time: '19:00', foodItems: ['1 cup khichdi (low salt)', '1 cup papaya (small)'], caloriesKcal: 430 },
      ],
      specialInstructions: 'Leach vegetables before cooking. Restrict potassium-rich foods (banana, orange, potato).',
      status: 'PENDING_APPROVAL', aiAssisted: true, aiModel: 'gpt-4o-mini',
    },
  });

  console.log('Seeding billing...');
  await prisma.invoice.upsert({
    where: { id: '00000000-0000-4000-8000-000000000031' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000031', hospitalId: apollo.id, patientId: pat2.id,
      invoiceNumber: 'APL-INV-2026-0001',
      items: [
        { description: 'Room charges (2 days, semi-private)', amount: 6000 },
        { description: 'Dietitian consultation', amount: 800 },
        { description: 'Lab panel', amount: 2400 },
      ],
      subtotal: 9200, taxRate: 0, taxAmount: 0, discount: 500, total: 8700, status: 'PAID', paidAt: new Date('2026-12-02'),
    },
  });

  console.log('Seeding daily statistics...');
  for (const h of [apollo, fortis]) {
    for (let d = 6; d >= 0; d--) {
      const day = new Date(Date.UTC(2026, 11, 5 + (6 - d)));
      await prisma.hospitalStatistic.upsert({
        where: { hospitalId_statDate: { hospitalId: h.id, statDate: day } },
        update: {},
        create: {
          hospitalId: h.id, statDate: day, admissions: 2 + ((d * 3) % 5), discharges: 1 + (d % 3),
          dietPlansPending: 1 + (d % 4), dietPlansApproved: 2 + (d % 3),
          revenueInr: 15000 + d * 2300 + (h.code.startsWith('F') ? 4000 : 0),
        },
      });
    }
  }

  console.log('Seeding kitchen menu + sample orders...');
  const { main: seedKitchen } = await import('./kitchen.js');
  await seedKitchen();

  console.log('Seed completed.');
}

// Kitchen (menu + sample orders) is now part of the full seed. It was
// previously a separate entrypoint nothing invoked, leaving fresh installs
// without MenuItem rows (found in V2.4 real-DB testing).

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
