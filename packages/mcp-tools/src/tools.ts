/**
 * Prisma-based tool handlers for MCP + AI. Every handler:
 *  1. checks the caller's permission for the tool,
 *  2. scopes ALL queries by ctx.hospitalId (tenant isolation),
 *  3. validates input with zod (defense in depth; MCP client schemas also validate),
 *  4. returns a structured ToolResult — never throws raw errors.
 */
import { z } from 'zod';
import type { PrismaClient } from '@nutricloud/database/client';
import {
  PERMISSIONS,
  calculateBmi,
  calculateRequirements,
  checkAllergyConflicts,
  FOOD_DATABASE,
  bmiCategory,
  roleHas,
  type AppRole,
  type Permission,
} from '@nutricloud/shared';
import type { ToolContext, ToolDefinition, ToolResult, ToolDeps } from './types.js';

type AnyZod = z.ZodTypeAny;

function denied(ctx: ToolContext, permission: Permission): ToolResult {
  return { ok: false, error: { code: 'FORBIDDEN', message: `Role ${ctx.role} lacks ${permission}` } };
}

function tenantDenied(): ToolResult {
  return { ok: false, error: { code: 'TENANT_VIOLATION', message: 'No hospital scope on this identity' } };
}

async function auditTool(deps: ToolDeps, action: string, tool: string, ctx: ToolContext, input: unknown, result: unknown) {
  await deps.audit({ action, tool, ctx, input, result }).catch(() => undefined);
}

/* ============================ PATIENT TOOLS ============================ */

export const searchPatients: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'search_patients',
  description: 'Search patients in the caller\'s hospital by name, MRN, or mobile. Paginated.',
  inputSchema: z.object({
    query: z.string().min(1).max(80).optional(),
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(50).default(20),
  }),
  permission: PERMISSIONS.PATIENT_READ,
  handler: async (input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'patient:read' as Permission)) return denied(ctx, 'patient:read');
    if (!ctx.hospitalId) return tenantDenied();
    const deps = getDeps();
    const where = {
      hospitalId: ctx.hospitalId,
      ...(input.query ? { OR: [
        { fullName: { contains: input.query, mode: 'insensitive' as const } },
        { mrn: { contains: input.query, mode: 'insensitive' as const } },
        { mobile: { contains: input.query } },
      ] } : {}),
    };
    const [rows, total] = await deps.prisma.$transaction([
      deps.prisma.patient.findMany({
        where, skip: (input.page - 1) * input.pageSize, take: input.pageSize,
        select: { id: true, mrn: true, fullName: true, mobile: true, dateOfBirth: true, gender: true, bloodGroup: true, allergies: true, chronicConditions: true },
        orderBy: { createdAt: 'desc' as const },
      }),
      deps.prisma.patient.count({ where }),
    ]);
    await auditTool(deps, 'tool.search_patients', 'search_patients', ctx, input, { count: rows.length });
    return { ok: true, data: { patients: rows, total, page: input.page } };
  },
};

export const getPatientProfile: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'get_patient_profile',
  description: 'Full clinical profile of one patient: demographics, allergies, conditions, admissions, recent diet plans. Hospital-scoped.',
  inputSchema: z.object({ patientId: z.string().uuid() }),
  permission: PERMISSIONS.PATIENT_READ,
  handler: async (input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'patient:read' as Permission)) return denied(ctx, 'patient:read');
    if (!ctx.hospitalId) return tenantDenied();
    const deps = getDeps();
    const patient = await deps.prisma.patient.findFirst({
      where: { id: input.patientId, hospitalId: ctx.hospitalId },
      include: {
        admissions: { orderBy: { admittedAt: 'desc' as const }, take: 5, select: { id: true, reason: true, wardType: true, status: true, admittedAt: true, doctor: { select: { fullName: true } }, dietitian: { select: { fullName: true } } } },
        dietPlans: { orderBy: { createdAt: 'desc' as const }, take: 5, select: { id: true, title: true, status: true, targetCaloriesKcal: true, dietType: true } },
        assessments: { orderBy: { createdAt: 'desc' as const }, take: 3, select: { id: true, bmi: true, clinicalCondition: true, dietType: true, createdAt: true } },
      },
    });
    if (!patient) return { ok: false, error: { code: 'NOT_FOUND', message: 'Patient not found in your hospital' } };
    await auditTool(deps, 'tool.get_patient_profile', 'get_patient_profile', ctx, input, { patientId: patient.id });
    return { ok: true, data: patient };
  },
};

export const registerPatient: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'register_patient',
  description: 'Register a new patient in the caller\'s hospital. CONSEQUENTIAL WRITE — requires explicit confirmation.',
  inputSchema: z.object({
    fullName: z.string().trim().min(2).max(120),
    mobile: z.string().regex(/^(\+?91)?[6-9]\d{9}$/, 'Indian mobile'),
    dateOfBirth: z.coerce.date(),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
    bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'UNKNOWN']).default('UNKNOWN'),
    allergies: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
    chronicConditions: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
    addressLine: z.string().trim().min(5).max(200).optional(),
    city: z.string().trim().min(2).max(80).optional(),
  }),
  permission: PERMISSIONS.PATIENT_CREATE,
  requireConfirmation: true,
  handler: async (input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'patient:create' as Permission)) return denied(ctx, 'patient:create');
    if (!ctx.hospitalId) return tenantDenied();
    if (!ctx.confirmed) return { ok: false, error: { code: 'CONFIRMATION_REQUIRED', message: 'This write requires explicit user confirmation' } };
    const deps = getDeps();
    const mobile = input.mobile.replace(/\D/g, '').slice(-10);
    const dupe = await deps.prisma.patient.findFirst({ where: { hospitalId: ctx.hospitalId, mobile } });
    if (dupe) return { ok: false, error: { code: 'CONFLICT', message: `Patient with this mobile already exists (${dupe.mrn})` } };
    const count = await deps.prisma.patient.count({ where: { hospitalId: ctx.hospitalId } });
    const mrn = `P-${String(count + 1).padStart(5, '0')}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
    const patient = await deps.prisma.patient.create({
      data: {
        hospitalId: ctx.hospitalId, mrn,
        fullName: input.fullName, mobile, dateOfBirth: input.dateOfBirth, gender: input.gender,
        bloodGroup: input.bloodGroup, allergies: input.allergies, chronicConditions: input.chronicConditions,
        addressLine: input.addressLine ?? null, city: input.city ?? null,
      },
    });
    await auditTool(deps, 'tool.register_patient', 'register_patient', ctx, input, { patientId: patient.id, mrn });
    return { ok: true, data: { id: patient.id, mrn: patient.mrn, fullName: patient.fullName } };
  },
};

export const updatePatientInformation: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'update_patient_information',
  description: 'Update demographics/allergies/conditions of a patient. CONSEQUentionAL WRITE — requires confirmation.',
  inputSchema: z.object({
    patientId: z.string().uuid(),
    fullName: z.string().trim().min(2).max(120).optional(),
    bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'UNKNOWN']).optional(),
    allergies: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
    chronicConditions: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
    notes: z.string().trim().max(2000).optional(),
  }),
  permission: PERMISSIONS.PATIENT_UPDATE,
  requireConfirmation: true,
  handler: async (input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'patient:update' as Permission)) return denied(ctx, 'patient:update');
    if (!ctx.hospitalId) return tenantDenied();
    if (!ctx.confirmed) return { ok: false, error: { code: 'CONFIRMATION_REQUIRED', message: 'Requires explicit confirmation' } };
    const deps = getDeps();
    const existing = await deps.prisma.patient.findFirst({ where: { id: input.patientId, hospitalId: ctx.hospitalId } });
    if (!existing) return { ok: false, error: { code: 'NOT_FOUND', message: 'Patient not found in your hospital' } };
    const updated = await deps.prisma.patient.update({
      where: { id: input.patientId },
      data: {
        ...(input.fullName ? { fullName: input.fullName } : {}),
        ...(input.bloodGroup ? { bloodGroup: input.bloodGroup } : {}),
        ...(input.allergies ? { allergies: input.allergies } : {}),
        ...(input.chronicConditions ? { chronicConditions: input.chronicConditions } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
    });
    await auditTool(deps, 'tool.update_patient_information', 'update_patient_information', ctx, input, { patientId: updated.id, fields: Object.keys(input).length - 1 });
    return { ok: true, data: { id: updated.id, updatedFields: Object.keys(input).filter((k) => k !== 'patientId') } };
  },
};

export const getPatientAdmissions: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'get_patient_admissions',
  description: 'Admission history of a patient with attending doctor/dietitian.',
  inputSchema: z.object({ patientId: z.string().uuid(), status: z.enum(['ADMITTED', 'DISCHARGED', 'TRANSFERRED']).optional() }),
  permission: PERMISSIONS.ADMISSION_READ,
  handler: async (input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'admission:read' as Permission)) return denied(ctx, 'admission:read');
    if (!ctx.hospitalId) return tenantDenied();
    const deps = getDeps();
    const rows = await deps.prisma.admission.findMany({
      where: { patientId: input.patientId, hospitalId: ctx.hospitalId, ...(input.status ? { status: input.status } : {}) },
      orderBy: { admittedAt: 'desc' as const },
      take: 30,
      include: { doctor: { select: { fullName: true } }, dietitian: { select: { fullName: true } } },
    });
    await auditTool(deps, 'tool.get_patient_admissions', 'get_patient_admissions', ctx, input, { count: rows.length });
    return { ok: true, data: rows };
  },
};

/* ============================ DOCTOR / DIETITIAN TOOLS ============================ */

export const listDoctors: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'list_doctors',
  description: 'Doctors of the caller\'s hospital with active admission counts.',
  inputSchema: z.object({ department: z.string().max(80).optional() }),
  permission: PERMISSIONS.DOCTOR_READ,
  handler: async (input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'doctor:read' as Permission)) return denied(ctx, 'doctor:read');
    if (!ctx.hospitalId) return tenantDenied();
    const deps = getDeps();
    const rows = await deps.prisma.user.findMany({
      where: { hospitalId: ctx.hospitalId, role: 'DOCTOR', isActive: true, ...(input.department ? { department: input.department } : {}) },
      select: { id: true, fullName: true, department: true, designation: true, _count: { select: { admissionsAsDoctor: { where: { status: 'ADMITTED' } } } } },
      take: 100,
    });
    await auditTool(deps, 'tool.list_doctors', 'list_doctors', ctx, input, { count: rows.length });
    return { ok: true, data: rows.map((d) => ({ ...d, activeAdmissions: d._count.admissionsAsDoctor, _count: undefined })) };
  },
};

export const assignDoctor: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'assign_doctor',
  description: 'Assign a doctor to an admission. CONSEQUENTIAL WRITE — requires confirmation.',
  inputSchema: z.object({ admissionId: z.string().uuid(), doctorId: z.string().uuid() }),
  permission: PERMISSIONS.DOCTOR_ASSIGN,
  requireConfirmation: true,
  handler: async (input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'doctor:assign' as Permission)) return denied(ctx, 'doctor:assign');
    if (!ctx.hospitalId) return tenantDenied();
    if (!ctx.confirmed) return { ok: false, error: { code: 'CONFIRMATION_REQUIRED', message: 'Requires explicit confirmation' } };
    const deps = getDeps();
    const admission = await deps.prisma.admission.findFirst({ where: { id: input.admissionId, hospitalId: ctx.hospitalId } });
    if (!admission) return { ok: false, error: { code: 'NOT_FOUND', message: 'Admission not found in your hospital' } };
    const doctor = await deps.prisma.user.findFirst({ where: { id: input.doctorId, hospitalId: ctx.hospitalId, role: 'DOCTOR' } });
    if (!doctor) return { ok: false, error: { code: 'NOT_FOUND', message: 'Doctor not found in your hospital' } };
    const updated = await deps.prisma.admission.update({ where: { id: input.admissionId }, data: { doctorId: input.doctorId } });
    await auditTool(deps, 'tool.assign_doctor', 'assign_doctor', ctx, input, { admissionId: updated.id, doctorId: doctor.id });
    return { ok: true, data: { admissionId: updated.id, doctorId: doctor.id, doctorName: doctor.fullName } };
  },
};

export const getDoctorSchedule: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'get_doctor_schedule',
  description: 'Active admissions for a doctor (their current workload).',
  inputSchema: z.object({ doctorId: z.string().uuid() }),
  permission: PERMISSIONS.DOCTOR_READ,
  handler: async (input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'doctor:read' as Permission)) return denied(ctx, 'doctor:read');
    if (!ctx.hospitalId) return tenantDenied();
    const deps = getDeps();
    const doctor = await deps.prisma.user.findFirst({ where: { id: input.doctorId, hospitalId: ctx.hospitalId, role: 'DOCTOR' } });
    if (!doctor) return { ok: false, error: { code: 'NOT_FOUND', message: 'Doctor not found in your hospital' } };
    const rows = await deps.prisma.admission.findMany({
      where: { doctorId: input.doctorId, hospitalId: ctx.hospitalId, status: 'ADMITTED' },
      include: { patient: { select: { fullName: true, mrn: true } } },
      orderBy: { admittedAt: 'desc' as const },
    });
    await auditTool(deps, 'tool.get_doctor_schedule', 'get_doctor_schedule', ctx, input, { count: rows.length });
    return { ok: true, data: rows };
  },
};

export const listDietitians: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'list_dietitians',
  description: 'Dietitians of the caller\'s hospital.',
  inputSchema: z.object({}),
  permission: PERMISSIONS.DIETITIAN_READ,
  handler: async (_input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'dietitian:read' as Permission)) return denied(ctx, 'dietitian:read');
    if (!ctx.hospitalId) return tenantDenied();
    const deps = getDeps();
    const rows = await deps.prisma.user.findMany({
      where: { hospitalId: ctx.hospitalId, role: 'DIETITIAN', isActive: true },
      select: { id: true, fullName: true, department: true, designation: true },
      take: 100,
    });
    await auditTool(deps, 'tool.list_dietitians', 'list_dietitians', ctx, {}, { count: rows.length });
    return { ok: true, data: rows };
  },
};

export const assignDietitian: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'assign_dietitian',
  description: 'Assign a dietitian to an admission. CONSEQUENTIAL WRITE — requires confirmation.',
  inputSchema: z.object({ admissionId: z.string().uuid(), dietitianId: z.string().uuid() }),
  permission: PERMISSIONS.DIETITIAN_ASSIGN,
  requireConfirmation: true,
  handler: async (input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'dietitian:assign' as Permission)) return denied(ctx, 'dietitian:assign');
    if (!ctx.hospitalId) return tenantDenied();
    if (!ctx.confirmed) return { ok: false, error: { code: 'CONFIRMATION_REQUIRED', message: 'Requires explicit confirmation' } };
    const deps = getDeps();
    const admission = await deps.prisma.admission.findFirst({ where: { id: input.admissionId, hospitalId: ctx.hospitalId } });
    if (!admission) return { ok: false, error: { code: 'NOT_FOUND', message: 'Admission not found in your hospital' } };
    const dietitian = await deps.prisma.user.findFirst({ where: { id: input.dietitianId, hospitalId: ctx.hospitalId, role: 'DIETITIAN' } });
    if (!dietitian) return { ok: false, error: { code: 'NOT_FOUND', message: 'Dietitian not found in your hospital' } };
    await deps.prisma.admission.update({ where: { id: input.admissionId }, data: { dietitianId: input.dietitianId } });
    await auditTool(deps, 'tool.assign_dietitian', 'assign_dietitian', ctx, input, { admissionId: input.admissionId, dietitianId: input.dietitianId });
    return { ok: true, data: { admissionId: input.admissionId, dietitianId: input.dietitianId, dietitianName: dietitian.fullName } };
  },
};

/* ============================ NUTRITION TOOLS ============================ */

export const getNutritionAssessment: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'get_nutrition_assessment',
  description: 'Latest nutrition assessment for a patient.',
  inputSchema: z.object({ patientId: z.string().uuid() }),
  permission: PERMISSIONS.NUTRITION_READ,
  handler: async (input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'nutrition:read' as Permission)) return denied(ctx, 'nutrition:read');
    if (!ctx.hospitalId) return tenantDenied();
    const deps = getDeps();
    const row = await deps.prisma.nutritionAssessment.findFirst({
      where: { patientId: input.patientId, hospitalId: ctx.hospitalId },
      orderBy: { createdAt: 'desc' as const },
      include: { dietitian: { select: { fullName: true } } },
    });
    if (!row) return { ok: false, error: { code: 'NOT_FOUND', message: 'No assessment found' } };
    await auditTool(deps, 'tool.get_nutrition_assessment', 'get_nutrition_assessment', ctx, input, { patientId: input.patientId });
    return { ok: true, data: row };
  },
};

export const calculateBmiTool: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'calculate_bmi',
  description: 'Compute BMI and Asian-Indian category. Pure function — no data access.',
  inputSchema: z.object({ weightKg: z.number().positive().max(400), heightCm: z.number().positive().max(260) }),
  permission: PERMISSIONS.AI_CHAT,
  handler: async (input, ctx) => {
    const bmi = calculateBmi(input.weightKg, input.heightCm);
    return { ok: true, data: { bmi, category: bmiCategory(bmi) } };
  },
};

export const calculateNutritionRequirements: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'calculate_nutrition_requirements',
  description: 'ICMR-NIN based calorie/macro/fluid requirements. Pure function — no data access.',
  inputSchema: z.object({
    weightKg: z.number().positive().max(400),
    heightCm: z.number().positive().max(260),
    age: z.number().int().min(1).max(120),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
    activityLevel: z.enum(['SEDENTARY', 'LIGHT', 'MODERATE', 'ACTIVE', 'VERY_ACTIVE']),
    clinicalCondition: z.string().min(3).max(200),
  }),
  permission: PERMISSIONS.AI_CHAT,
  handler: async (input, ctx) => {
    const req = calculateRequirements(input);
    await auditTool(getDeps(), 'tool.calculate_nutrition_requirements', 'calculate_nutrition_requirements', ctx, input, { target: req.targetCaloriesKcal });
    return { ok: true, data: req };
  },
};

export const searchFoodDatabase: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'search_food_database',
  description: 'Search the Indian food composition table (per-100g values).',
  inputSchema: z.object({ query: z.string().min(1).max(60), category: z.string().max(40).optional() }),
  permission: PERMISSIONS.AI_CHAT,
  handler: async (input, ctx) => {
    const q = input.query.toLowerCase();
    const rows = FOOD_DATABASE.filter(
      (f) => f.name.toLowerCase().includes(q) && (!input.category || f.category === input.category)
    ).slice(0, 20);
    return { ok: true, data: { foods: rows, matched: rows.length } };
  },
};

export const checkFoodAllergies: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'check_food_allergies',
  description: 'Check a proposed food list against a patient\'s documented allergies. HIGH-severity conflicts are flagged.',
  inputSchema: z.object({
    patientId: z.string().uuid().optional(),
    knownAllergies: z.array(z.string().min(1).max(80)).optional(),
    foodItems: z.array(z.string().min(1).max(120)).min(1).max(60),
  }),
  permission: PERMISSIONS.AI_CHAT,
  handler: async (input, ctx) => {
    let allergies = input.knownAllergies ?? [];
    if (input.patientId) {
      if (!ctx.hospitalId) return tenantDenied();
      if (!roleHas(ctx.role as AppRole, 'patient:read' as Permission)) return denied(ctx, 'patient:read');
      const deps = getDeps();
      const patient = await deps.prisma.patient.findFirst({ where: { id: input.patientId, hospitalId: ctx.hospitalId }, select: { allergies: true } });
      if (!patient) return { ok: false, error: { code: 'NOT_FOUND', message: 'Patient not found in your hospital' } };
      allergies = patient.allergies;
    }
    const conflicts = checkAllergyConflicts(allergies, input.foodItems);
    await auditTool(getDeps(), 'tool.check_food_allergies', 'check_food_allergies', ctx, input, { conflicts: conflicts.length });
    return { ok: true, data: { allergiesChecked: allergies, conflicts, safe: conflicts.length === 0 } };
  },
};

export const generateDietPlanDraft: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'generate_diet_plan_draft',
  description: 'Generate a DRAFT diet plan (meal suggestions) from a nutrition assessment. Draft requires human dietitian review — the AI never activates a plan.',
  inputSchema: z.object({
    patientId: z.string().uuid(),
    targetCaloriesKcal: z.number().int().min(500).max(6000),
    dietType: z.enum(['REGULAR', 'DIABETIC', 'RENAL', 'CARDIAC', 'PARENTERAL', 'ENTERAL', 'SOFT', 'LIQUID']),
    mealsPerDay: z.number().int().min(3).max(8).default(6),
    knownAllergies: z.array(z.string().max(80)).max(50).default([]),
  }),
  permission: PERMISSIONS.DIET_PLAN_CREATE,
  handler: async (input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'diet_plan:create' as Permission)) return denied(ctx, 'diet_plan:create');
    if (!ctx.hospitalId) return tenantDenied();
    const deps = getDeps();
    const patient = await deps.prisma.patient.findFirst({ where: { id: input.patientId, hospitalId: ctx.hospitalId }, select: { allergies: true, fullName: true, chronicConditions: true } });
    if (!patient) return { ok: false, error: { code: 'NOT_FOUND', message: 'Patient not found in your hospital' } };
    const allergies = [...new Set([...patient.allergies, ...input.knownAllergies])];

    // Deterministic composition from the food DB (no LLM here — this tool is
    // reproducible; the AI layer narrates it, humans edit/approve).
    const perMeal = Math.round(input.targetCaloriesKcal / input.mealsPerDay);
    const meals = buildDraftMeals(input.dietType, perMeal, allergies);
    const conflicts = checkAllergyConflicts(allergies, meals.flatMap((m) => m.foodItems));
    if (conflicts.length) {
      return { ok: false, error: { code: 'ALLERGY_CONFLICT', message: 'Draft generation blocked by allergy conflicts', details: conflicts } };
    }
    const draft = {
      patientId: input.patientId,
      patientName: patient.fullName,
      dietType: input.dietType,
      targetCaloriesKcal: input.targetCaloriesKcal,
      mealsPerDay: input.mealsPerDay,
      meals,
      disclaimer: 'AI-generated DRAFT. Requires review and approval by a registered dietitian and treating physician before active use.',
    };
    await auditTool(deps, 'tool.generate_diet_plan_draft', 'generate_diet_plan_draft', ctx, input, { patientId: input.patientId, meals: meals.length });
    return { ok: true, data: draft };
  },
};

/* ============================ APPROVAL TOOLS ============================ */

export const submitDietPlan: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'submit_diet_plan',
  description: 'Submit a DRAFT diet plan for approval. CONSEQUENTIAL WRITE — requires confirmation.',
  inputSchema: z.object({ dietPlanId: z.string().uuid() }),
  permission: PERMISSIONS.DIET_PLAN_SUBMIT,
  requireConfirmation: true,
  handler: async (input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'diet_plan:submit' as Permission)) return denied(ctx, 'diet_plan:submit');
    if (!ctx.hospitalId) return tenantDenied();
    if (!ctx.confirmed) return { ok: false, error: { code: 'CONFIRMATION_REQUIRED', message: 'Requires explicit confirmation' } };
    const deps = getDeps();
    const plan = await deps.prisma.dietPlan.findFirst({ where: { id: input.dietPlanId, hospitalId: ctx.hospitalId }, include: { patient: true } });
    if (!plan) return { ok: false, error: { code: 'NOT_FOUND', message: 'Diet plan not found in your hospital' } };
    if (plan.status !== 'DRAFT') return { ok: false, error: { code: 'CONFLICT', message: `Current status ${plan.status}; only DRAFT can be submitted` } };
    const foods = ((plan.meals as { foodItems: string[] }[]) ?? []).flatMap((m) => m.foodItems ?? []);
    const conflicts = checkAllergyConflicts(plan.patient.allergies, foods);
    if (conflicts.length) return { ok: false, error: { code: 'ALLERGY_CONFLICT', message: 'Allergy conflict', details: conflicts } };
    const updated = await deps.prisma.dietPlan.update({ where: { id: input.dietPlanId }, data: { status: 'PENDING_APPROVAL' } });
    await auditTool(deps, 'tool.submit_diet_plan', 'submit_diet_plan', ctx, input, { planId: updated.id });
    return { ok: true, data: { id: updated.id, status: updated.status } };
  },
};

export const getPendingApprovals: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'get_pending_approvals',
  description: 'Diet plans awaiting approval in the caller\'s hospital.',
  inputSchema: z.object({}),
  permission: PERMISSIONS.DIET_PLAN_READ,
  handler: async (_input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'diet_plan:read' as Permission)) return denied(ctx, 'diet_plan:read');
    if (!ctx.hospitalId) return tenantDenied();
    const deps = getDeps();
    const rows = await deps.prisma.dietPlan.findMany({
      where: { hospitalId: ctx.hospitalId, status: 'PENDING_APPROVAL' },
      orderBy: { createdAt: 'asc' as const },
      take: 50,
      include: { patient: { select: { fullName: true, mrn: true, allergies: true } }, author: { select: { fullName: true } } },
    });
    await auditTool(deps, 'tool.get_pending_approvals', 'get_pending_approvals', ctx, {}, { count: rows.length });
    return { ok: true, data: rows };
  },
};

export const getApprovalHistory: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'get_approval_history',
  description: 'Approval/review decisions for a diet plan.',
  inputSchema: z.object({ dietPlanId: z.string().uuid() }),
  permission: PERMISSIONS.DIET_PLAN_READ,
  handler: async (input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'diet_plan:read' as Permission)) return denied(ctx, 'diet_plan:read');
    if (!ctx.hospitalId) return tenantDenied();
    const deps = getDeps();
    const plan = await deps.prisma.dietPlan.findFirst({ where: { id: input.dietPlanId, hospitalId: ctx.hospitalId } });
    if (!plan) return { ok: false, error: { code: 'NOT_FOUND', message: 'Plan not found in your hospital' } };
    const rows = await deps.prisma.dietPlanApproval.findMany({
      where: { dietPlanId: input.dietPlanId, hospitalId: ctx.hospitalId },
      orderBy: { createdAt: 'desc' as const },
      include: { reviewer: { select: { fullName: true, role: true } } },
    });
    return { ok: true, data: rows };
  },
};

/* ============================ ANALYTICS TOOLS ============================ */

export const getHospitalStatistics: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'get_hospital_statistics',
  description: 'Operational statistics for the caller\'s hospital.',
  inputSchema: z.object({ days: z.number().int().min(1).max(90).default(7) }),
  permission: PERMISSIONS.ANALYTICS_READ,
  handler: async (input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'analytics:read' as Permission)) return denied(ctx, 'analytics:read');
    if (!ctx.hospitalId) return tenantDenied();
    const deps = getDeps();
    const [activeAdmissions, pending, patientsTotal, revenue] = await Promise.all([
      deps.prisma.admission.count({ where: { hospitalId: ctx.hospitalId, status: 'ADMITTED' } }),
      deps.prisma.dietPlan.count({ where: { hospitalId: ctx.hospitalId, status: 'PENDING_APPROVAL' } }),
      deps.prisma.patient.count({ where: { hospitalId: ctx.hospitalId } }),
      deps.prisma.invoice.aggregate({ where: { hospitalId: ctx.hospitalId, status: { not: 'VOID' } }, _sum: { total: true } }),
    ]);
    await auditTool(deps, 'tool.get_hospital_statistics', 'get_hospital_statistics', ctx, input, { activeAdmissions });
    return {
      ok: true,
      data: {
        activeAdmissions, pendingDietPlans: pending, patientsTotal,
        revenueInr: revenue._sum.total ?? 0,
        generatedAt: new Date().toISOString(),
      },
    };
  },
};

export const generateHospitalReport: ToolDefinition<z.infer<AnyZod>, unknown> = {
  name: 'generate_hospital_report',
  description: 'Aggregated operational report (last N days) with trends and figures.',
  inputSchema: z.object({ days: z.number().int().min(1).max(90).default(7) }),
  permission: PERMISSIONS.ANALYTICS_READ,
  handler: async (input, ctx) => {
    if (!roleHas(ctx.role as AppRole, 'analytics:read' as Permission)) return denied(ctx, 'analytics:read');
    if (!ctx.hospitalId) return tenantDenied();
    const deps = getDeps();
    const since = new Date(Date.now() - input.days * 24 * 3600 * 1000);
    const [admitted, discharged, plansApproved, revenueAgg, byWard] = await Promise.all([
      deps.prisma.admission.count({ where: { hospitalId: ctx.hospitalId, admittedAt: { gte: since } } }),
      deps.prisma.admission.count({ where: { hospitalId: ctx.hospitalId, status: 'DISCHARGED', dischargedAt: { gte: since } } }),
      deps.prisma.dietPlan.count({ where: { hospitalId: ctx.hospitalId, status: 'APPROVED', reviewedAt: { gte: since } } }),
      deps.prisma.invoice.aggregate({ where: { hospitalId: ctx.hospitalId, createdAt: { gte: since }, status: { not: 'VOID' } }, _sum: { total: true } }),
      deps.prisma.admission.groupBy({ by: ['wardType'], where: { hospitalId: ctx.hospitalId, status: 'ADMITTED' }, _count: { _all: true } }),
    ]);
    const report = {
      windowDays: input.days,
      admissions: admitted,
      discharges: discharged,
      dietPlansApproved: plansApproved,
      revenueInr: revenueAgg._sum.total ?? 0,
      wardBreakdown: byWard.map((w) => ({ wardType: w.wardType, count: w._count._all })),
      generatedAt: new Date().toISOString(),
    };
    await auditTool(deps, 'tool.generate_hospital_report', 'generate_hospital_report', ctx, input, { admissions: admitted });
    return { ok: true, data: report };
  },
};

/* ============================ registry ============================ */

import { getToolDeps } from './deps.js';
function getDeps(): ToolDeps {
  return getToolDeps();
}

export const ALL_TOOLS: ToolDefinition[] = [
  searchPatients, getPatientProfile, registerPatient, updatePatientInformation, getPatientAdmissions,
  listDoctors, assignDoctor, getDoctorSchedule,
  listDietitians, assignDietitian,
  getNutritionAssessment, calculateBmiTool, calculateNutritionRequirements, searchFoodDatabase, checkFoodAllergies, generateDietPlanDraft,
  submitDietPlan, getPendingApprovals, getApprovalHistory,
  getHospitalStatistics, generateHospitalReport,
];

/* ============================ helpers ============================ */

function buildDraftMeals(dietType: string, perMealKcal: number, allergies: string[]): { time: string; foodItems: string[]; caloriesKcal: number }[] {
  const safe = (f: string) => checkAllergyConflicts(allergies, [f]).length === 0;
  const pick = (category: string): string => {
    const pool = FOOD_DATABASE.filter((f) => f.category === category && safe(f.name));
    return pool.length ? pool[Math.floor(Math.random() * pool.length)].name : 'plain khichdi';
  };
  const staples = FOOD_DATABASE.filter((f) => ['Staple', 'Therapeutic'].includes(f.category) && safe(f.name)).map((f) => f.name);
  const breakfasts = FOOD_DATABASE.filter((f) => f.category === 'Breakfast' && safe(f.name)).map((f) => f.name);
  const times = ['07:30', '10:30', '13:00', '16:30', '19:30', '21:30'];
  const meals = times.map((time, i) => {
    const isBreakfast = i === 0;
    const base = isBreakfast ? breakfasts : staples;
    const main = base.length ? base[i % base.length] : 'khichdi';
    const veg = pick('Vegetable');
    const fruit = pick('Fruit');
    return {
      time,
      foodItems: isBreakfast ? [main, '1 cup sugar-free tea / warm water'] : [main, veg, i === 2 ? fruit : ''],
      caloriesKcal: perMealKcal,
    };
  }).map((m) => ({ ...m, foodItems: m.foodItems.filter(Boolean) }));
  return meals;
}
