import type { NextApiRequest, NextApiResponse } from 'next';
import { getNestHandler } from '@nutricloud/api/serverless';

/**
 * Disables Next.js body parsing so NestJS/Express receives the raw body buffer
 * (required for raw-body webhook HMAC verification and SSE streaming).
 */
export const config = {
  api: {
    bodyParser: false,
    externalResolver: true,
  },
};

export default async function handler(req: NextApiRequest, res: NextApiResponse): Promise<void> {
  const expressApp = await getNestHandler();
  expressApp(req, res);
}
