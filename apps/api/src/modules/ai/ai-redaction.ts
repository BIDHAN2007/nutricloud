/**
 * PHI / secret redaction for AI persistence (V2.4, audit M1).
 *
 * AI conversation history is stored in Postgres. Tool results can contain
 * patient names, mobile numbers, emails and clinical identifiers. Retention
 * policy: history is fine for the operator's own audit trail, but sensitive
 * fields are masked in the PERSISTED form (redacted=true on the message row).
 *
 * What is redacted in persisted tool payloads:
 *   - mobile numbers (10-digit Indian format, with/without +91)
 *   - email addresses
 *   - patient names (name/fullName/mrn fields)
 *   - blood group / allergy / condition lists are CLINICAL data the operator
 *     already needs — retained (they are the tool's purpose), but they never
 *     leave the tenant boundary (all tools are hospital-scoped).
 */
const MOBILE_RE = /(?:\+91[\s-]?)?[6-9]\d{9}/g;
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const SENSITIVE_KEYS = /^(name|fullName|patientName|mrn|mobile|phone|email|contact|emergencyContact(Name|Phone)?)$/i;

/** Mask a scalar value if it looks like a mobile/email. */
function maskScalar(value: unknown): unknown {
  if (typeof value === 'string') {
    return value
      .replace(MOBILE_RE, (m) => (m.startsWith('+') ? '+91•••••' : '•••••') + m.slice(-3))
      .replace(EMAIL_RE, (e) => e.replace(/^(.{2}).*(@.*)$/, '$1••$2'));
  }
  return value;
}

/** Recursively redact sensitive keys and contact-shaped scalars in-place. */
export function redactToolResult(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactToolResult);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.test(k) && typeof v === 'string') {
        out[k] = v.length <= 2 ? '••' : `${v.slice(0, 1)}••`;
      } else {
        out[k] = redactToolResult(v);
      }
    }
    return out;
  }
  return maskScalar(value);
}

/** Redact a user's chat message before persisting (contact info only — the
 *  message itself is the operator's words, retained verbatim). */
export function redactMessageText(text: string): { text: string; redacted: boolean } {
  const masked = maskScalar(text);
  return {
    text: typeof masked === 'string' ? masked : text,
    redacted: masked !== text,
  };
}

/** Sanitize internal error text before it reaches a client (audit M3). */
export function sanitizeError(e: unknown): { code: string; message: string } {
  const msg = (e as Error)?.message ?? '';
  if (msg.startsWith('AI_UNAVAILABLE')) {
    return { code: 'AI_UNAVAILABLE', message: 'The AI assistant is not configured on this server (OPENAI_API_KEY missing).' };
  }
  // Never surface raw provider/DB internals; log the full detail server-side.
  return { code: 'AI_ERROR', message: 'The assistant hit an unexpected error. Please retry.' };
}
