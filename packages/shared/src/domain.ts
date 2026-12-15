/**
 * Domain contracts shared across services (API DTO validation, MCP tool input
 * schemas, AI tool parameters, web form validation).
 */
import { z } from 'zod';
import { PaginationQuery } from './api.js';

export const MobileRegex = /^(\+?91)?[6-9]\d{9}$/;

export const IndianMobile = z
  .string()
  .trim()
  .regex(MobileRegex, 'Must be a valid Indian mobile number');

/** Normalizes to 10-digit national format. */
export function normalizeMobile(input: string): string {
  const digits = input.replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export const EmailSchema = z.string().trim().toLowerCase().email();

export const GoogleIdTokenHint = z.string().min(10);

/* ---------- Hospital ---------- */
export const HospitalCreate = z.object({
  name: z.string().trim().min(3).max(120),
  code: z.string().trim().min(2).max(16).regex(/^[A-Z0-9-]+$/, 'Uppercase alphanumeric code'),
  addressLine: z.string().trim().min(5).max(200),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  postalCode: z.string().trim().regex(/^\d{6}$/, '6-digit PIN'),
  contactEmail: EmailSchema,
  contactPhone: z.string().trim().min(8).max(16),
  gstNumber: z.string().trim().regex(/^[0-9A-Z]{15}$/, '15-char GST').optional(),
});

/* ---------- Patient ---------- */
export const Gender = z.enum(['MALE', 'FEMALE', 'OTHER']);
export const BloodGroup = z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'UNKNOWN']);

export const PatientCreate = z.object({
  fullName: z.string().trim().min(2).max(120),
  mobile: IndianMobile,
  email: EmailSchema.optional(),
  dateOfBirth: z.coerce.date(),
  gender: Gender,
  bloodGroup: BloodGroup.default('UNKNOWN'),
  addressLine: z.string().trim().min(5).max(200).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  state: z.string().trim().min(2).max(80).optional(),
  postalCode: z.string().trim().regex(/^\d{6}$/).optional(),
  allergies: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
  chronicConditions: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
  emergencyContactName: z.string().trim().min(2).max(120).optional(),
  emergencyContactMobile: IndianMobile.optional(),
  notes: z.string().trim().max(2000).optional(),
});

export const PatientUpdate = PatientCreate.partial();

/* ---------- Admission ---------- */
export const AdmissionCreate = z.object({
  patientId: z.string().uuid(),
  doctorId: z.string().uuid().optional(),
  dietitianId: z.string().uuid().optional(),
  reason: z.string().trim().min(5).max(300),
  wardType: z.enum(['GENERAL', 'SEMI_PRIVATE', 'PRIVATE', 'ICU', 'HDU']),
  bedNumber: z.string().trim().min(1).max(20).optional(),
  admittingDoctorNotes: z.string().trim().max(2000).optional(),
});

export const AdmissionUpdate = z.object({
  doctorId: z.string().uuid().optional(),
  dietitianId: z.string().uuid().optional(),
  status: z.enum(['ADMITTED', 'DISCHARGED', 'TRANSFERRED']).optional(),
  wardType: z.enum(['GENERAL', 'SEMI_PRIVATE', 'PRIVATE', 'ICU', 'HDU']).optional(),
  bedNumber: z.string().trim().max(20).optional(),
  dischargeNotes: z.string().trim().max(2000).optional(),
});

/* ---------- Nutrition ---------- */
export const NutritionAssessmentCreate = z.object({
  patientId: z.string().uuid(),
  admissionId: z.string().uuid().optional(),
  weightKg: z.coerce.number().positive().max(400),
  heightCm: z.coerce.number().positive().max(260),
  activityLevel: z.enum(['SEDENTARY', 'LIGHT', 'MODERATE', 'ACTIVE', 'VERY_ACTIVE']),
  clinicalCondition: z.string().trim().min(3).max(200),
  dietType: z.enum(['REGULAR', 'DIABETIC', 'RENAL', 'CARDIAC', 'PARENTERAL', 'ENTERAL', 'SOFT', 'LIQUID']).default('REGULAR'),
  allergyNotes: z.array(z.string().trim().max(80)).max(50).default([]),
  labNotes: z.string().trim().max(2000).optional(),
});

export const NutritionRequirements = z.object({
  weightKg: z.coerce.number().positive().max(400),
  heightCm: z.coerce.number().positive().max(260),
  age: z.coerce.number().int().min(1).max(120),
  gender: Gender,
  activityLevel: z.enum(['SEDENTARY', 'LIGHT', 'MODERATE', 'ACTIVE', 'VERY_ACTIVE']),
  clinicalCondition: z.string().trim().min(3).max(200),
});

/* ---------- Diet plan ---------- */
export const MealItem = z.object({
  time: z.string().trim().min(2).max(40),
  foodItems: z.array(z.string().trim().min(1).max(120)).min(1).max(30),
  caloriesKcal: z.coerce.number().min(0).max(5000).optional(),
  notes: z.string().trim().max(300).optional(),
});

export const DietPlanCreate = z.object({
  patientId: z.string().uuid(),
  admissionId: z.string().uuid().optional(),
  assessmentId: z.string().uuid().optional(),
  title: z.string().trim().min(3).max(140),
  targetCaloriesKcal: z.coerce.number().int().min(500).max(6000),
  proteinG: z.coerce.number().min(0).max(600).optional(),
  carbsG: z.coerce.number().min(0).max(1200).optional(),
  fatsG: z.coerce.number().min(0).max(600).optional(),
  dietType: z.enum(['REGULAR', 'DIABETIC', 'RENAL', 'CARDIAC', 'PARENTERAL', 'ENTERAL', 'SOFT', 'LIQUID']),
  meals: z.array(MealItem).min(1).max(12),
  specialInstructions: z.string().trim().max(2000).optional(),
});

export const DietPlanReview = z.object({
  reviewNotes: z.string().trim().min(3).max(2000),
});

/* ---------- Billing ---------- */
export const InvoiceCreate = z.object({
  patientId: z.string().uuid(),
  admissionId: z.string().uuid().optional(),
  items: z
    .array(z.object({ description: z.string().trim().min(2).max(200), amount: z.coerce.number().min(0) }))
    .min(1)
    .max(50),
  taxRate: z.coerce.number().min(0).max(28).default(0),
  discount: z.coerce.number().min(0).default(0),
  dueDate: z.coerce.date().optional(),
});

/* ---------- Auth ---------- */
export const OtpRequest = z.object({
  identifier: z.string().trim().min(5).max(120),
  channel: z.enum(['EMAIL', 'MOBILE']),
});

export const OtpVerify = z.object({
  identifier: z.string().trim().min(5).max(120),
  channel: z.enum(['EMAIL', 'MOBILE']),
  code: z.string().trim().regex(/^\d{6}$/, '6-digit code'),
  context: z.enum(['LOGIN', 'PASSWORD_RESET']).default('LOGIN'),
});

export const PasswordLogin = z.object({
  email: EmailSchema,
  password: z.string().min(8).max(128),
});

export const PasswordRegister = z.object({
  email: EmailSchema,
  password: z.string().min(8).max(128),
  fullName: z.string().trim().min(2).max(120),
  mobile: IndianMobile.optional(),
  address: z.string().trim().min(5).max(240).optional(),
});

export const RefreshRequest = z.object({ refreshToken: z.string().min(10) });

export const ListQuery = PaginationQuery;

/* ---------- Food menu & meal orders (cloud kitchen) ---------- */
export const DietTypes = z.enum(['ALL', 'NORMAL', 'LIQUID', 'BLAND', 'THERAPEUTIC', 'SPECIAL']);
export type DietTypeValue = z.infer<typeof DietTypes>;

export const PlaceOrderItem = z.object({
  menuItemId: z.string().uuid(),
  quantity: z.coerce.number().int().min(1).max(10),
});

export const PlaceOrder = z.object({
  patientId: z.string().uuid(),
  admissionId: z.string().uuid().optional(),
  items: z.array(PlaceOrderItem).min(1).max(20),
  paymentMethod: z.enum(['UPI', 'CARD', 'PAYTM', 'COD']).default('UPI'),
  wardRoom: z.string().trim().min(1).max(40),
  bedNumber: z.string().trim().min(1).max(20).optional(),
  notes: z.string().trim().max(300).optional(),
});

export const OrderStatusUpdate = z.object({
  status: z.enum(['PLACED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED']),
});

// Type companions (input/output shapes) for controllers.
export type PlaceOrderInput = z.infer<typeof PlaceOrder>;
export type OrderStatusUpdateInput = z.infer<typeof OrderStatusUpdate>;

// Type companions (input/output shapes) for controllers.
export type PatientCreateInput = z.infer<typeof PatientCreate>;
export type PatientUpdateInput = z.infer<typeof PatientUpdate>;
export type AdmissionCreateInput = z.infer<typeof AdmissionCreate>;
export type AdmissionUpdateInput = z.infer<typeof AdmissionUpdate>;
export type NutritionAssessmentCreateInput = z.infer<typeof NutritionAssessmentCreate>;
export type DietPlanCreateInput = z.infer<typeof DietPlanCreate>;
export type DietPlanReviewInput = z.infer<typeof DietPlanReview>;
export type InvoiceCreateInput = z.infer<typeof InvoiceCreate>;
