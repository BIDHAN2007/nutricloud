/** Shared token verification (same secret + issuer as the REST API). */
import { JsonWebTokenError, TokenExpiredError, verify as jwtVerify } from 'jsonwebtoken';

export class TokenVerificationError extends Error {}

export function verifyAccessToken(token: string): {
  userId: string; authIdentityId: string; role: string; hospitalId: string | null; sessionId: string; email?: string; mobile?: string;
} {
  const secret = process.env.ACCESS_TOKEN_SECRET;
  if (!secret) throw new TokenVerificationError('missing-secret');
  try {
    const d = jwtVerify(token, secret, { issuer: process.env.JWT_ISSUER || 'nutricloud' }) as Record<string, unknown>;
    return {
      userId: d.sub as string, authIdentityId: d.identity as string, role: d.role as string,
      hospitalId: (d.hospitalId as string | null) ?? null, sessionId: d.sessionId as string,
      email: d.email as string | undefined, mobile: d.mobile as string | undefined,
    };
  } catch (e) {
    if (e instanceof TokenExpiredError) throw new TokenVerificationError('expired');
    if (e instanceof JsonWebTokenError) throw new TokenVerificationError('invalid');
    throw new TokenVerificationError('invalid');
  }
}
