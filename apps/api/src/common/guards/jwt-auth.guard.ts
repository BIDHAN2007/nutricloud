import { CanActivate, ExecutionContext, HttpException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES } from '@nutricloud/shared';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { RequestWithUser, AuthenticatedRequest } from '../decorators/current-user.decorator.js';
import { SessionRevocationService } from '../../infra/session-revocation.service.js';
import { TokenVerificationError, verifyAccessToken } from '../auth/token.js';

/**
 * Authenticates requests from the `Authorization: Bearer <jwt>` header.
 * Attaches req.user on success; throws 401 with a standardized code otherwise.
 * Session revocation (logout / logout-all / password reset / lockout) is
 * honored via the Redis-backed SessionRevocationService — a revoked session's
 * access token is rejected IMMEDIATELY, not only at refresh time (V2.4, audit A2).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly revocation: SessionRevocationService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const req = context.switchToHttp().getRequest<RequestWithUser>();

    const attachUser = (): boolean => {
      const header = req.headers?.authorization;
      if (typeof header !== 'string' || !header.startsWith('Bearer ')) return false;
      const user = tryParse(header.slice(7));
      if (!user) return false;
      req.user = { ...user, permissions: [] };
      return true;
    };

    if (isPublic) {
      attachUser(); // optional user context on public routes
      return true;
    }

    const header = req.headers?.authorization;
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
      throw new HttpException({ code: ERROR_CODES.UNAUTHENTICATED, message: 'Missing bearer token' }, 401);
    }
    const user = tryParse(header.slice(7));
    if (!user) {
      throw new HttpException({ code: ERROR_CODES.UNAUTHENTICATED, message: 'Invalid or expired token' }, 401);
    }
    // V2.4: revoked sessions (logout, logout-all, password reset) are rejected
    // immediately even while the JWT signature itself is still valid.
    if (await this.revocation.isRevoked(user.sessionId)) {
      throw new HttpException({ code: ERROR_CODES.UNAUTHENTICATED, message: 'Session revoked. Please sign in again.' }, 401);
    }
    req.user = { ...user, permissions: [] };
    return true;
  }
}

function tryParse(token: string): Omit<AuthenticatedRequest, 'permissions'> | null {
  try {
    return verifyAccessToken(token);
  } catch {
    return null;
  }
}

export { TokenVerificationError };
