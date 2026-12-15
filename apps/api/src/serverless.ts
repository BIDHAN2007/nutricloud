import type { IncomingMessage, ServerResponse } from 'node:http';
import { createConfiguredApp } from './app-factory.js';

type ExpressHandler = (req: IncomingMessage, res: ServerResponse) => void;

let cachedHandlerPromise: Promise<ExpressHandler> | null = null;

/**
 * Returns a warm-cached Express request handler backed by NestJS AppModule.
 * Safe for Vercel Serverless Functions (Next.js `pages/api/v1/[...path].ts`).
 */
export function getNestHandler(): Promise<ExpressHandler> {
  if (!cachedHandlerPromise) {
    cachedHandlerPromise = createConfiguredApp()
      .then(async ({ app }) => {
        await app.init();
        return app.getHttpAdapter().getInstance() as unknown as ExpressHandler;
      })
      .catch((err) => {
        cachedHandlerPromise = null;
        throw err;
      });
  }
  return cachedHandlerPromise;
}
