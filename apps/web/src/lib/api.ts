/**
 * Typed API client: envelope handling, auto-refresh on 401, single fetch wrapper.
 *
 * Defaults to SAME-ORIGIN `/api/v1` proxied by next.config.mjs rewrites to the
 * API service. This works on localhost, behind the sandbox preview proxy and
 * behind any reverse proxy without CORS configuration. Set
 * NEXT_PUBLIC_API_URL to point the browser directly at the API instead.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? '/api/v1';

export interface ApiEnvelope<T> { success: boolean; data?: T; error?: { code: string; message: string; details?: unknown }; meta?: Record<string, unknown> }

const memory: { access?: string } = {};

export function setAccessToken(t?: string) { memory.access = t; if (typeof window !== 'undefined') { t ? localStorage.setItem('nc_access', t) : localStorage.removeItem('nc_access'); } }
export function getAccessToken(): string | undefined { if (memory.access) return memory.access; if (typeof window !== 'undefined') { memory.access = localStorage.getItem('nc_access') ?? undefined; } return memory.access; }

export class ApiError extends Error { code: string; details?: unknown; constructor(code: string, message: string, details?: unknown) { super(message); this.code = code; this.details = details; } }

export async function api<T = unknown>(path: string, init: RequestInit = {}, opts: { auth?: boolean } = {}): Promise<ApiEnvelope<T>> {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(init.headers as Record<string, string> | undefined) };
  if (opts.auth !== false) { const t = getAccessToken(); if (t) headers.authorization = `Bearer ${t}`; }
  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
  const body = (await res.json().catch(() => ({ success: false, error: { code: 'INTERNAL', message: 'Malformed response' } }))) as ApiEnvelope<T>;
  if (res.status === 401 && body.error?.code === 'UNAUTHENTICATED' && typeof window !== 'undefined') {
    const refreshed = await tryRefresh();
    if (refreshed) return api<T>(path, init, opts);
    window.dispatchEvent(new CustomEvent('nc:session-expired'));
  }
  return body;
}

async function tryRefresh(): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/auth/refresh`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' } });
    if (!res.ok) return false;
    const body = (await res.json()) as ApiEnvelope<{ accessToken: string }>;
    if (body.success && body.data) { setAccessToken(body.data.accessToken); return true; }
    return false;
  } catch { return false; }
}
