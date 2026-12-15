/**
 * Demo seed — richer data for staging demos (extra patients, admissions,
 * AI conversations, notifications). Extends the base seed.
 */
import { PrismaClient } from '@prisma/client';
import { calculateBmi } from '@nutricloud/shared';

const prisma = new PrismaClient();

const FIRST = ['Asha', 'Vivek', 'Nandini', 'Prakash', 'Meera', 'Sushant', 'Geeta', 'Imran', 'Kalyani', 'Rohit', 'Sadhana', 'Tushar'];
const LAST = ['Bhaskar', 'Choudhary', 'Dandekar', 'Eswaran', 'Fadnavis', 'Gokhale', 'Hegde', 'Iqbal', 'Joshi', 'Kulkarni'];
const CONDITIONS = ['Type 2 Diabetes', 'Hypertension', 'CKD Stage 2', 'Post-op recovery', 'Anemia', 'Obesity class I', 'Hypothyroidism'];
const WARDS = ['GENERAL', 'SEMI_PRIVATE', 'PRIVATE', 'ICU'] as const;
const DIET_TYPES = ['REGULAR', 'DIABETIC', 'RENAL', 'CARDIAC', 'SOFT'] as const;

async function main() {
  const apollo = await prisma.hospital.findUniqueOrThrow({ where: { code: 'APOLLO-NGP' } });
  const staff = await prisma.user.findMany({ where: { hospitalId: apollo.id } });
  const doctors = staff.filter((u) => u.role === 'DOCTOR');
  const dietitians = staff.filter((u) => u.role === 'DIETITIAN');
  if (!doctors.length || !dietitians.length) throw new Error('Run base seed first (npm run db:seed)');

  let created = 0;
  for (let i = 0; i < 24; i++) {
    const name = `${FIRST[i % FIRST.length]} ${LAST[(i * 3) % LAST.length]}`;
    const mrn = `APL-P-1${String(i + 1).padStart(3, '0')}`;
    const mobile = `9822${String(100000 + i * 137).slice(0, 6)}`;
    const patient = await prisma.patient.upsert({
      where: { hospitalId_mrn: { hospitalId: apollo.id, mrn } },
      update: {},
      create: {
        hospitalId: apollo.id, mrn, fullName: name, mobile,
        dateOfBirth: new Date(1955 + (i % 45), (i * 5) % 12, 1 + (i % 28)),
        gender: i % 2 === 0 ? 'MALE' : 'FEMALE',
        bloodGroup: ['A+', 'B+', 'O+', 'AB+'][i % 4],
        allergies: i % 5 === 0 ? ['milk'] : [],
        chronicConditions: [CONDITIONS[i % CONDITIONS.length]],
        city: 'Nagpur', state: 'Maharashtra', postalCode: '440001',
      },
    });
    if (i % 3 !== 2) {
      const status = i % 7 === 0 ? 'DISCHARGED' : 'ADMITTED';
      await prisma.admission.create({
        data: {
          hospitalId: apollo.id, patientId: patient.id,
          doctorId: doctors[i % doctors.length].id,
          dietitianId: i % 2 === 0 ? dietitians[i % dietitians.length].id : undefined,
          reason: `${CONDITIONS[i % CONDITIONS.length]} — inpatient management`,
          wardType: WARDS[i % WARDS.length], status,
          dischargedAt: status === 'DISCHARGED' ? new Date() : null,
        },
      });
    }
    created++;
  }
  console.log(`Demo: created ${created} extra patients with admissions`);

  // pending diet plans for the approval queue
  const pendingPatients = await prisma.patient.findMany({ where: { hospitalId: apollo.id }, take: 5 });
  for (let i = 0; i < pendingPatients.length; i++) {
    const p = pendingPatients[i];
    const existing = await prisma.dietPlan.findFirst({ where: { hospitalId: apollo.id, patientId: p.id, status: 'PENDING_APPROVAL' } });
    if (existing) continue;
    await prisma.dietPlan.create({
      data: {
        hospitalId: apollo.id, patientId: p.id, authorId: dietitians[i % dietitians.length].id,
        title: `Draft plan for ${p.fullName}`, targetCaloriesKcal: 1700 + i * 50,
        dietType: DIET_TYPES[i % DIET_TYPES.length],
        meals: [
          { time: '08:00', foodItems: ['Idli (2)', 'Sambar (1 cup)'], caloriesKcal: 320 },
          { time: '13:00', foodItems: ['Roti (2)', 'Sabzi', 'Dal'], caloriesKcal: 520 },
          { time: '19:30', foodItems: ['Khichdi', 'Curd'], caloriesKcal: 430 },
        ],
        status: 'PENDING_APPROVAL',
      },
    });
  }
  console.log('Demo: pending diet plans ready');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
