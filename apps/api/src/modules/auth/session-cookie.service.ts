import { Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppConfigService } from '../../config/index.js';

/**
 * Secure httpOnly refresh-token cookie. `httpOnly`, `sameSite=lax`,
 * `secure` in staging/production, path-scoped to the refresh endpoint.
 */
@Injectable()
export class SessionCookieService {
  constructor(private readonly config: AppConfigService) {}

  setRefreshCookie(res: Response, rawToken: string, expiresAt: Date): void {
    res.cookie?.(this.config.get('SESSION_COOKIE_NAME'), rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.get('COOKIE_SECURE'),
      path: `${this.config.get('API_PREFIX')}/${this.config.get('API_VERSION')}/auth`,
      expires: expiresAt,
    });
  }

  readRefreshCookie(req: Request): string | undefined {
    const cookies = (req as { cookies?: Record<string, string> }).cookies ?? {};
    const name = this.config.get('SESSION_COOKIE_NAME');
    const raw = cookies[name];
    return typeof raw === 'string' && raw.length > 10 ? raw : undefined;
  }

  clearRefreshCookie(res: Response): void {
    res.cookie?.(this.config.get('SESSION_COOKIE_NAME'), '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.get('COOKIE_SECURE'),
      path: `${this.config.get('API_PREFIX')}/${this.config.get('API_VERSION')}/auth`,
      expires: new Date(0),
    });
  }
}
