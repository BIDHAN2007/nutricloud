import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from './redis.service.js';

/**
 * Session-revocation registry (V2.4, audit finding A2).
 *
 * Access-token verification is stateless; logout/lockout/password-reset/
 * logout-all must therefore bite IMMEDIATELY on the (still-valid-signature)
 * access token, not only at refresh time. This registry keeps a Redis set of
 * revoked session ids with TTL = access-token TTL, so:
 *   - JwtAuthGuard checks membership synchronously (single Redis GET per request);
 *   - the WS handshake checks the same registry;
 *   - once the access token would have expired anyway, the entry disappears.
 *
 * Logout-all (many sessions) writes each id. Password change revokes all
 * sessions of the identity — handled by auth.service calling revokeMany().
 */
const KEY = 'nc:revoked_sessions';
const MAX_TTL_SECONDS = 60 * 60; // hard cap; access tokens are much shorter-lived

@Injectable()
export class SessionRevocationService {
  private readonly logger = new Logger('SessionRevocation');

  constructor(private readonly redis: RedisService) {}

  /** Revoke a single session's outstanding access tokens. */
  async revoke(sessionId: string, ttlSeconds: number): Promise<void> {
    if (!sessionId) return;
    const ttl = Math.min(Math.max(ttlSeconds, 60), MAX_TTL_SECONDS);
    try {
      await this.redis.connection.sadd(KEY, sessionId);
      await this.redis.connection.expire(KEY, ttl);
      // TTL refresh keeps other live entries alive; per-id expiry is best-effort
      // (the set TTL is refreshed on every revoke, which is sufficient because
      // the access-token TTL bounds how long any stale token can matter).
    } catch (e) {
      this.logger.error(`Failed to revoke session ${sessionId}: ${(e as Error).message}`);
    }
  }

  /** Revoke many sessions at once (logout-all, password reset). */
  async revokeMany(sessionIds: string[], ttlSeconds: number): Promise<void> {
    for (const id of sessionIds) {
      await this.revoke(id, ttlSeconds);
    }
  }

  /** Fast membership test used by the JWT guard and WS handshake. */
  async isRevoked(sessionId: string): Promise<boolean> {
    if (!sessionId) return false;
    try {
      return (await this.redis.connection.sismember(KEY, sessionId)) === 1;
    } catch {
      // Redis down: fail CLOSED is wrong here (would log out everyone on a
      // cache blip); fail OPEN preserves V2.3 behavior and the token still
      // expires by TTL. Refresh-time session checks remain DB-authoritative.
      return false;
    }
  }
}
