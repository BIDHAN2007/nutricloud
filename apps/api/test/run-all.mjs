/**
 * Node-native test runner for NutriCloud API suites.
 *
 * Why not Jest: our workspace packages are ESM-authored with .js import
 * specifiers; Jest's CJS transform + moduleNameMapper cannot resolve them
 * cleanly (verified: suites failed to LOAD, 0 tests ran). Node 24's built-in
 * test runner runs TypeScript directly with zero config and the same
 * assertions semantics (node:assert). CI invokes this via `npm run test -w apps/api`.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const testDir = join(import.meta.dirname, '..', 'test');
const files = readdirSync(testDir).filter((f) => f.endsWith('.spec.ts') || f.endsWith('-spec.ts'));

const env = {
  ...process.env,
  NODE_ENV: 'test',
  DATABASE_URL: process.env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5433/nutricloud',
  REDIS_URL: process.env.REDIS_URL ?? 'redis://127.0.0.1:6380',
  ACCESS_TOKEN_SECRET: process.env.ACCESS_TOKEN_SECRET ?? 'test-secret-test-secret-1234',
};

const results = [];
for (const f of files) {
  const path = join(testDir, f);
  console.log(`\n=== ${f} ===`);
  const r = spawnSync(process.execPath, ['--test', `--test-reporter=spec`, path], {
    env,
    stdio: 'inherit',
    cwd: join(import.meta.dirname, '..'),
  });
  results.push({ file: f, status: r.status ?? 1 });
}

const failed = results.filter((r) => r.status !== 0);
console.log('\n========== SUMMARY ==========');
for (const r of results) console.log(`${r.status === 0 ? 'PASS' : 'FAIL'}  ${r.file}`);
if (failed.length) {
  console.error(`${failed.length} suite(s) failed`);
  process.exit(1);
}
console.log('All suites passed');
