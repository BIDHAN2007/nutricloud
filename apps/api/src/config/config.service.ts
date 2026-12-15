import { Injectable } from '@nestjs/common';
import type { Env } from './env.schema.js';

let validated: Env | null = null;

/**
 * Typed env accessor. Validates ONCE from process.env using the zod schema
 * (shared validation with ConfigModule.forRoot(load: [envConfig])), then
 * serves typed values. No ConfigService dependency (global module ordering
 * makes that fragile across feature modules).
 */
@Injectable()
export class AppConfigService {
  constructor() {
    if (!validated) {
      // Import schema lazily to avoid cycles
      const { EnvSchema } = require('./env.schema.js') as typeof import('./env.schema.js');
      const parsed = EnvSchema.safeParse(process.env);
      if (!parsed.success) {
        const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
        throw new Error(`Invalid environment configuration: ${issues}`);
      }
      validated = parsed.data;
    }
  }

  get<K extends keyof Env>(key: K): Env[K] {
    return validated![key];
  }
}
