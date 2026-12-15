/**
 * Shared webhook-secret crypto (AES-256-GCM) used by both the controller and
 * tests. Kept in a plain module with explicit key parameters so tests can use
 * their own key without env mutation races.
 */
import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto';

const SALT = 'nutricloud-webhook-secret-v1';

export function deriveKeyFrom(master: string): Buffer {
  return scryptSync(master, SALT, 32);
}

/** AES-256-GCM: iv(12) | tag(16) | ciphertext, base64. */
export function encryptWithKey(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ct]).toString('base64');
}

export function decryptWithKey(blob: string, key: Buffer): string {
  const raw = Buffer.from(blob, 'base64');
  if (raw.length < 29) throw new Error('invalid-blob');
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ct = raw.subarray(28);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
}

/** Test-friendly wrapper: explicit master secret. */
export function encryptSecretIsolated(plain: string, master: string): string {
  return encryptWithKey(plain, deriveKeyFrom(master));
}
