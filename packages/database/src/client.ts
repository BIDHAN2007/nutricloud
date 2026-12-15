import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient({
  log: process.env.PRISMA_LOG === 'query' ? ['query'] : ['warn', 'error'],
});

export type Prisma = PrismaClient;
export * from '@prisma/client';
