/**
 * Standardized API envelope: { success, data | error, meta? }.
 * Shared by REST API, MCP tool results and AI tool outputs.
 */
import { z } from 'zod';

export interface ApiMeta {
  page?: number;
  pageSize?: number;
  total?: number;
  totalPages?: number;
  [key: string]: unknown;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: ApiMeta;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiError {
  success: false;
  error: ApiErrorDetail;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

export function ok<T>(data: T, meta?: ApiMeta): ApiSuccess<T> {
  return { success: true, data, ...(meta ? { meta } : {}) };
}

export function fail(code: string, message: string, details?: unknown): ApiError {
  return { success: false, error: { code, message, ...(details !== undefined ? { details } : {}) } };
}

/** Paginated query contract used by all list endpoints. */
export const PaginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  search: z.string().trim().max(120).optional(),
});
export type PaginationQueryType = z.infer<typeof PaginationQuery>;

export const Uuid = z.string().uuid();

/** Real-time event names (WebSocket). */
export const WS_EVENTS = {
  DASHBOARD_STATS: 'dashboard:stats',
  PATIENT_CREATED: 'patient:created',
  PATIENT_UPDATED: 'patient:updated',
  ADMISSION_CREATED: 'admission:created',
  ADMISSION_UPDATED: 'admission:updated',
  ADMISSION_DISCHARGED: 'admission:discharged',
  DOCTOR_ASSIGNED: 'admission:doctor_assigned',
  DIETITIAN_ASSIGNED: 'admission:dietitian_assigned',
  DIET_PLAN_SUBMITTED: 'dietplan:submitted',
  DIET_PLAN_APPROVED: 'dietplan:approved',
  DIET_PLAN_REJECTED: 'dietplan:rejected',
  NOTIFICATION: 'notification:new',
  ACTIVITY: 'activity:feed',
  ORDER_PLACED: 'order:placed',
  ORDER_STATUS: 'order:status',
} as const;

export type WsEventName = (typeof WS_EVENTS)[keyof typeof WS_EVENTS];
