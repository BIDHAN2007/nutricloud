import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * V2.4 (audit A3): global request throttling.
 *
 * Strategy: a conservative GLOBAL limit (300 req/min per IP by default, env
 * tunable) stops abuse without touching normal UI traffic, and a STRICTER
 * 'auth' profile is applied on the sensitive auth endpoints via @Throttle
 * (see AuthController). Limits throw the standard 429 with the shared
 * RATE_LIMITED error code via the global exceptions filter.
 *
 * Tracker keys on req.ip (respects the proxy hop when trust proxy is set).
 */
@Injectable()
export class HttpThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, unknown>): Promise<string> {
    return (req?.ip as string | undefined) ?? 'unknown-ip';
  }
}
