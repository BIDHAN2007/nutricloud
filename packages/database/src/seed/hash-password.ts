/**
 * Small CLI to generate the seed demo-password argon2 hash.
 * Usage: tsx src/seed/hash-password.ts 'ChangeMe#2024'
 * Output goes to stdout; paste into SEED_DEMO_PASSWORD_HASH.
 */
import { hashPassword } from '../util/hash.js';

const pwd = process.argv[2];
if (!pwd) {
  console.error('Usage: tsx src/seed/hash-password.ts <password>');
  process.exit(1);
}
hashPassword(pwd).then((h) => console.log(h));
