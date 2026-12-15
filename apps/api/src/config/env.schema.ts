import { registerAs } from '@nestjs/config';
import { z } from 'zod';

/**
 * Environment schema. The app REFUSES to boot when required vars are missing —
 * a missing provider credential degrades that provider to a no-op with loud
 * logging (never a fake success), but a broken core config (DB/Redis) is fatal.
 */
export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_PREFIX: z.string().default('/api'),
  API_VERSION: z.string().default('v1'),
  DATABASE_URL: z.string().min(10, 'DATABASE_URL is required'),
  DIRECT_URL: z.string().optional(),
  REDIS_MODE: z.enum(['redis', 'memory']).default('redis'),
  REDIS_URL: z.string().default('redis://127.0.0.1:6379'),

  // Auth
  JWT_ISSUER: z.string().default('nutricloud'),
  ACCESS_TOKEN_SECRET: z
    .string()
    .min(16)
    .default('dev-only-insecure-access-secret')
    .refine((v) => v !== 'dev-only-insecure-access-secret' || process.env.NODE_ENV !== 'production', {
      message: 'ACCESS_TOKEN_SECRET must be set to a strong random value in production (generate: openssl rand -hex 32)',
    }),
  ACCESS_TOKEN_TTL_SEC: z.coerce.number().default(900),
  REFRESH_TOKEN_TTL_SEC: z.coerce.number().default(60 * 60 * 24 * 7),
  OTP_TTL_SEC: z.coerce.number().default(300),
  OTP_MAX_ATTEMPTS: z.coerce.number().default(5),
  OTP_RESEND_COOLDOWN_SEC: z.coerce.number().default(60),
  SESSION_COOKIE_NAME: z.string().default('nc_session'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    // production defaults to SECURE cookies (HTTPS-only refresh cookie)
    .default(process.env.NODE_ENV === 'production' ? 'true' : 'false')
    .transform((v) => v === 'true'),

  // Providers — optional; absence disables that channel with WARN logs.
  MSG91_AUTH_KEY: z.string().optional(),
  MSG91_TEMPLATE_ID_MOBILE_LOGIN: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.string().optional().default('NutriCloud <onboarding@resend.dev>'),
  GOOGLE_CLIENT_ID: z.string().optional(),

  // AI
  AI_PROVIDER: z.enum(['openai']).default('openai'),
  OPENAI_API_KEY: z.string().optional(),
  AI_MODEL: z.string().default('gpt-4o-mini'),
  AI_DAILY_TOKEN_LIMIT: z.coerce.number().default(200000),
  AI_DEBUG: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),

  // CORS / web
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  CORS_ORIGINS: z.string().optional(),

  // File storage (Cloudinary)
  CLOUDINARY_URL: z.string().optional(),

  // MCP
  MCP_TRANSPORT: z.enum(['stdio', 'http']).default('http'),
  MCP_HTTP_PORT: z.coerce.number().default(4001),
  MCP_API_KEYS_ENABLED: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
});

export type Env = z.infer<typeof EnvSchema>;

export const envConfig = registerAs('env', () => {
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return parsed.data;
});
