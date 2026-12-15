/** Argon2id password hashing for the API (shared conventions with seeds). */
import argon2 from 'argon2';
import { createHash } from 'node:crypto';

export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, { type: argon2.argon2id });
}

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  return argon2.verify(hash, plain);
}

/** OTP codes at rest: fast SHA-256 (6-digit, short-lived, attempt-capped). */
export function hashOtp(code: string): string {
  return createHash('sha256').update(`otp:${code}`).digest('hex');
}
