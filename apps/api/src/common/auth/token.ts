import { createHmac, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { sign as jwtSign, verify as jwtVerify, JsonWebTokenError, TokenExpiredError } from 'jsonwebtoken';

export class TokenVerificationError extends Error {}

export interface AccessTokenClaims {
  sub: string; // userId
  identity: string;
  role: string;
  hospitalId: string | null;
  sessionId: string;
  email?: string;
  mobile?: string;
  iat?: number;
  exp?: number;
}

export interface VerifiedToken {
  userId: string;
  authIdentityId: string;
  role: string;
  hospitalId: string | null;
  sessionId: string;
  email?: string;
  mobile?: string;
}

/**
 * HS256 access tokens, 15 min default. Refresh tokens are opaque random
 * strings stored only as SHA-256 hashes in Session rows (never in JWTs).
 */
export function signAccessToken(claims: Omit<AccessTokenClaims, 'iat' | 'exp'>, secret: string, ttlSeconds: number): string {
  return jwtSign(claims as Record<string, unknown>, secret, { expiresIn: ttlSeconds, issuer: 'nutricloud' });
}

export function verifyAccessToken(token: string): VerifiedToken {
  const secret = process.env.ACCESS_TOKEN_SECRET;
  if (!secret) throw new TokenVerificationError('missing-secret');
  try {
    const decoded = jwtVerify(token, secret, { issuer: process.env.JWT_ISSUER || 'nutricloud' }) as AccessTokenClaims;
    return {
      userId: decoded.sub,
      authIdentityId: decoded.identity,
      role: decoded.role,
      hospitalId: decoded.hospitalId,
      sessionId: decoded.sessionId,
      email: decoded.email,
      mobile: decoded.mobile,
    };
  } catch (e) {
    if (e instanceof TokenExpiredError) throw new TokenVerificationError('expired');
    if (e instanceof JsonWebTokenError) throw new TokenVerificationError('invalid');
    throw new TokenVerificationError('invalid');
  }
}

/** Opaque refresh token: raw returned to client, hash stored server-side. */
export function generateRefreshToken(): { raw: string; hash: string } {
  const raw = randomBytes(32).toString('base64url');
  return { raw, hash: sha256(raw) };
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function hmacSha256(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

/** Constant-time string compare (webhook signatures, cookie tokens). */
export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}
