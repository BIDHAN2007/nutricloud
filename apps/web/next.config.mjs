/**
 * Next.js configuration for both:
 *   1. Split dev/Docker/Railway mode (when `API_ORIGIN` is set -> rewrites `/api/v1/*` and `/socket.io/*` to `API_ORIGIN`)
 *   2. Single-project Vercel serverless mode (no `API_ORIGIN` -> `/api/v1/*` handled by `src/pages/api/v1/[...path].ts` running NestJS)
 */
const apiOrigin = process.env.API_ORIGIN || '';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  compress: true,
  images: { unoptimized: true },
  serverExternalPackages: [
    '@nestjs/common',
    '@nestjs/core',
    '@nestjs/platform-express',
    '@nestjs/swagger',
    '@prisma/client',
    'argon2',
    'bullmq',
    'ioredis',
    'openai',
    'resend',
    'google-auth-library',
    'swagger-ui-express',
    '@nutricloud/api',
    '@nutricloud/database',
    '@nutricloud/mcp-tools',
  ],
  outputFileTracingIncludes: {
    '/api/v1/[...path]': [
      '../../apps/api/dist/**/*',
      '../../packages/shared/dist/**/*',
      '../../packages/shared/dist-cjs/**/*',
      '../../packages/shared/package.json',
      '../../packages/database/dist/**/*',
      '../../packages/database/dist-cjs/**/*',
      '../../packages/database/package.json',
      '../../packages/mcp-tools/dist/**/*',
      '../../packages/mcp-tools/dist-cjs/**/*',
      '../../packages/mcp-tools/package.json',
      '../../node_modules/.prisma/client/**/*',
      '../../node_modules/@prisma/client/**/*',
      '../../packages/database/prisma/**/*',
    ],
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      const prev = Array.isArray(config.externals) ? config.externals : [config.externals].filter(Boolean);
      config.externals = [
        ...prev,
        '@nutricloud/api/serverless',
        '@nutricloud/api',
        '@nutricloud/shared',
        '@nutricloud/database',
        '@nutricloud/mcp-tools',
      ];
    }
    return config;
  },
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL ?? '/api/v1',
    NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL ?? '',
    NEXT_PUBLIC_REALTIME_ENABLED: process.env.NEXT_PUBLIC_REALTIME_ENABLED ?? (apiOrigin ? 'true' : 'false'),
  },
  async rewrites() {
    if (!apiOrigin) return [];
    return [
      // REST API: `/api/v1/*` -> `${apiOrigin}/api/v1/*`
      { source: '/api/v1/:path*', destination: `${apiOrigin}/api/v1/:path*` },
      // Socket.io: `/socket.io/*` -> `${apiOrigin}/socket.io/*` (upgrade handled by Next)
      { source: '/socket.io/:path*', destination: `${apiOrigin}/socket.io/:path*` },
    ];
  },
};
export default nextConfig;
