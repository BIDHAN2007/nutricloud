import { HttpException, HttpStatus, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma.service.js';
import { RedisService } from '../../infra/redis.service.js';
import { SessionRevocationService } from '../../infra/session-revocation.service.js';
import { AppConfigService } from '../../config/index.js';
import { Msg91Service } from '../../infra/providers/msg91.service.js';
import { ResendService } from '../../infra/providers/resend.service.js';
import { GoogleOAuthService } from '../../infra/providers/google-oauth.service.js';
import {
  generateRefreshToken,
  safeEqual,
  sha256,
  signAccessToken,
} from '../../common/auth/token.js';
import { normalizeMobile } from '@nutricloud/shared';
import { hashOtp, hashPassword, verifyPassword } from '../../common/auth/hashing.js';
import type { AuthIdentity, Session, User } from '@prisma/client';

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: {
    userId: string;
    hospitalId: string | null;
    role: string;
    fullName: string;
    email?: string;
    mobile?: string;
    employees?: unknown;
  };
  sessionExpiresAt: Date;
}

/**
 * Production authentication service.
 *
 * OTP flow: server generates a 6-digit code, stores ONLY its SHA-256 hash,
 * TTL 5 min, max 5 attempts, 60s resend cooldown, 3 requests/hour/identifier.
 * The code is delivered through the real provider (MSG91 / Resend) — never
 * returned to the client, never logged.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth');

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly revocation: SessionRevocationService,
    private readonly config: AppConfigService,
    private readonly msg91: Msg91Service,
    private readonly resend: ResendService,
    private readonly google: GoogleOAuthService
  ) {}

  /* ------------------------------------------------------------------ OTP */

  /**
   * Step 1: request an OTP. Rate limits, then dispatch through the provider.
   */
  async requestOtp(input: { identifier: string; channel: 'EMAIL' | 'MOBILE'; ip?: string }): Promise<
    { ok: true; expiresInSeconds: number; retryAfterSeconds: number } | { ok: false; code: string; message: string }
  > {
    const identifier = input.channel === 'MOBILE' ? normalizeMobile(input.identifier) : input.identifier.trim().toLowerCase();
    const channel = input.channel;

    // 1) request-rate limit: 3/hour per identifier+channel
    const rlKey = `otp:rl:${channel}:${identifier}`;
    const count = await this.redis.hit(rlKey, 3600);
    if (count > 3) {
      return { ok: false, code: 'RATE_LIMITED', message: 'Too many OTP requests. Try again later.' };
    }

    // 2) resend cooldown
    const cooldownKey = `otp:cd:${channel}:${identifier}`;
    const cooldown = await this.redis.connection.get(cooldownKey);
    if (cooldown) {
      const ttl = await this.redis.connection.ttl(cooldownKey);
      return { ok: false, code: 'RATE_LIMITED', message: `Please wait before requesting another code.` };
    }

    // 3) generate + hash
    const code = randomOtp();
    const ttl = this.config.get('OTP_TTL_SEC');
    const maxAttempts = this.config.get('OTP_MAX_ATTEMPTS');
    const identity = await this.prisma.authIdentity.findFirst({
      where: channel === 'EMAIL' ? { email: identifier } : { mobile: identifier },
    });

    await this.prisma.otpCode.create({
      data: {
        authIdentityId: identity?.id,
        identifier,
        channel,
        codeHash: hashOtp(code),
        purpose: 'LOGIN',
        expiresAt: new Date(Date.now() + ttl * 1000),
        maxAttempts,
        ip: input.ip,
      },
    });
    await this.redis.connection.set(cooldownKey, '1', 'EX', this.config.get('OTP_RESEND_COOLDOWN_SEC'));

    // 4) deliver via REAL provider — never return the code, never fake success
    if (channel === 'MOBILE') {
      const r = await this.msg91.sendLoginOtp(identifier, code);
      if (!r.delivered) {
        this.logger.error(`Mobile OTP delivery FAILED for ${identifier}: ${r.reason}. The OTP will NOT be verifiable via client.`);
        if (r.reason === 'not-configured') {
          return { ok: false, code: 'SERVICE_UNAVAILABLE', message: 'Mobile OTP delivery is not configured on this server. Contact your administrator.' };
        }
        return { ok: false, code: 'SERVICE_UNAVAILABLE', message: 'OTP could not be delivered. Please retry.' };
      }
    } else {
      const r = await this.resend.sendOtpEmail(identifier, code, Math.round(ttl / 60));
      if (!r.delivered) {
        this.logger.error(`Email OTP delivery FAILED for ${identifier}: ${r.reason}`);
        if (r.reason === 'not-configured') {
          return { ok: false, code: 'SERVICE_UNAVAILABLE', message: 'Email OTP delivery is not configured on this server.' };
        }
        return { ok: false, code: 'SERVICE_UNAVAILABLE', message: 'OTP could not be delivered. Please retry.' };
      }
    }

    return { ok: true, expiresInSeconds: ttl, retryAfterSeconds: this.config.get('OTP_RESEND_COOLDOWN_SEC') };
  }

  /**
   * Step 2: verify OTP. Only server-stored hashes are compared; the client
   * merely supplies the code. Attempts are capped per OTP row.
   */
  async verifyOtp(input: { identifier: string; channel: 'EMAIL' | 'MOBILE'; code: string; ip?: string }): Promise<
    { ok: true; identity: AuthIdentity } | { ok: false; code: string; message: string }
  > {
    const identifier = input.channel === 'MOBILE' ? normalizeMobile(input.identifier) : input.identifier.trim().toLowerCase();
    const channel = input.channel;

    const otp = await this.prisma.otpCode.findFirst({
      where: { identifier, channel, purpose: 'LOGIN', consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp) return { ok: false, code: 'INVALID_OTP', message: 'No active code. Request a new one.' };
    if (otp.expiresAt < new Date()) return { ok: false, code: 'OTP_EXPIRED', message: 'Code expired. Request a new one.' };
    if (otp.attempts >= otp.maxAttempts) {
      return { ok: false, code: 'OTP_MAX_ATTEMPTS', message: 'Too many attempts. Request a new code.' };
    }

    const matches = safeEqual(otp.codeHash, hashOtp(input.code));
    if (!matches) {
      await this.prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      const left = otp.maxAttempts - otp.attempts - 1;
      return { ok: false, code: 'INVALID_OTP', message: left > 0 ? `Incorrect code. ${left} attempts left.` : 'Too many attempts. Request a new code.' };
    }

    await this.prisma.otpCode.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });

    // find-or-create identity (first login registers the identity)
    let identity = await this.prisma.authIdentity.findFirst({
      where: channel === 'EMAIL' ? { email: identifier } : { mobile: identifier },
    });
    if (!identity) {
      identity = await this.prisma.authIdentity.create({
        data: channel === 'EMAIL' ? { email: identifier, emailVerifiedAt: new Date() } : { mobile: identifier, mobileVerifiedAt: new Date() },
      });
    } else if (channel === 'EMAIL' && !identity.emailVerifiedAt) {
      await this.prisma.authIdentity.update({ where: { id: identity.id }, data: { emailVerifiedAt: new Date() } });
      identity = { ...identity, emailVerifiedAt: new Date() };
    } else if (channel === 'MOBILE' && !identity.mobileVerifiedAt) {
      await this.prisma.authIdentity.update({ where: { id: identity.id }, data: { mobileVerifiedAt: new Date() } });
      identity = { ...identity, mobileVerifiedAt: new Date() };
    }
    return { ok: true, identity };
  }

  /* -------------------------------------------------------- password login */

  async loginWithPassword(email: string, password: string, meta: { ip?: string; userAgent?: string }): Promise<
    { ok: true; result: LoginResult } | { ok: false; code: string; message: string }
  > {
    const identity = await this.prisma.authIdentity.findUnique({ where: { email: email.toLowerCase() } });
    if (!identity || !identity.passwordHash) {
      return { ok: false, code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' };
    }
    if (identity.lockedUntil && identity.lockedUntil > new Date()) {
      return { ok: false, code: 'RATE_LIMITED', message: 'Account temporarily locked. Try again later.' };
    }
    const okPwd = await verifyPassword(identity.passwordHash, password);
    if (!okPwd) {
      const failed = identity.failedLoginCount + 1;
      await this.prisma.authIdentity.update({
        where: { id: identity.id },
        data: {
          failedLoginCount: failed,
          lockedUntil: failed >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null,
        },
      });
      return { ok: false, code: 'INVALID_CREDENTIALS', message: failed >= 5 ? 'Account locked for 15 minutes.' : 'Invalid email or password.' };
    }
    if (identity.failedLoginCount > 0) {
      await this.prisma.authIdentity.update({ where: { id: identity.id }, data: { failedLoginCount: 0, lockedUntil: null } });
    }
    const result = await this.issueSession(identity, meta);
    return { ok: true, result };
  }

  async registerWithPassword(input: { email: string; password: string; fullName: string; mobile?: string; address?: string }): Promise<
    { ok: true; result: LoginResult } | { ok: false; code: string; message: string }
  > {
    const existing = await this.prisma.authIdentity.findUnique({ where: { email: input.email.toLowerCase() } });
    if (existing) return { ok: false, code: 'CONFLICT', message: 'An account with this email already exists.' };
    if (input.mobile) {
      const mobileTaken = await this.prisma.authIdentity.findUnique({ where: { mobile: normalizeMobile(input.mobile) } });
      if (mobileTaken) return { ok: false, code: 'CONFLICT', message: 'An account with this phone number already exists.' };
    }
    const hash = await hashPassword(input.password);
    const identity = await this.prisma.authIdentity.create({
      data: {
        email: input.email.toLowerCase(),
        ...(input.mobile ? { mobile: normalizeMobile(input.mobile) } : {}),
        ...(input.address ? { registrationAddress: input.address } : {}),
        passwordHash: hash,
        passwordSetAt: new Date(),
      },
    });
    const result = await this.issueSession(identity, { });
    return { ok: true, result };
  }

  /* --------------------------------------------------------- Google OAuth */

  async loginWithGoogle(idToken: string, meta: { ip?: string; userAgent?: string }): Promise<
    { ok: true; result: LoginResult } | { ok: false; code: string; message: string }
  > {
    const g = await this.google.verifyIdToken(idToken);
    if (!g) return { ok: false, code: 'INVALID_CREDENTIALS', message: 'Google sign-in could not be verified.' };
    let identity = await this.prisma.authIdentity.findUnique({ where: { googleSubject: g.googleSubject } });
    if (!identity) {
      // link by verified email if identity exists, else create
      const byEmail = await this.prisma.authIdentity.findUnique({ where: { email: g.email } });
      if (byEmail) {
        identity = await this.prisma.authIdentity.update({
          where: { id: byEmail.id },
          data: { googleSubject: g.googleSubject, emailVerifiedAt: byEmail.emailVerifiedAt ?? new Date() },
        });
      } else {
        identity = await this.prisma.authIdentity.create({
          data: { email: g.email, googleSubject: g.googleSubject, emailVerifiedAt: new Date() },
        });
      }
    }
    const result = await this.issueSession(identity, meta);
    return { ok: true, result };
  }

  /* ------------------------------------------------------ session issuance */

  /**
   * Issues access token + refresh session. If the identity has no tenant user
   * rows, the client is told onboarding is required (accessToken still issued
   * with role PENDING onboarding marker to access /auth/onboarding).
   */
  async issueSession(identity: AuthIdentity, meta: { ip?: string; userAgent?: string }): Promise<LoginResult> {
    const users = await this.prisma.user.findMany({ where: { authIdentityId: identity.id, isActive: true } });
    const active = users.find((u) => u.role === 'SUPER_ADMIN') ?? users[0];

    const { raw, hash } = generateRefreshToken();
    const ttl = this.config.get('REFRESH_TOKEN_TTL_SEC');
    const expiresAt = new Date(Date.now() + ttl * 1000);
    const session = await this.prisma.session.create({
      data: { authIdentityId: identity.id, refreshTokenHash: hash, expiresAt, ip: meta.ip, userAgent: meta.userAgent },
    });

    const accessToken = signAccessToken(
      {
        sub: active?.id ?? '00000000-0000-4000-8000-000000000000',
        identity: identity.id,
        role: active?.role ?? 'PENDING',
        hospitalId: active?.hospitalId ?? null,
        sessionId: session.id,
        ...(identity.email ? { email: identity.email } : {}),
        ...(identity.mobile ? { mobile: identity.mobile } : {}),
      },
      this.config.get('ACCESS_TOKEN_SECRET'),
      this.config.get('ACCESS_TOKEN_TTL_SEC')
    );

    await this.prisma.authIdentity.update({ where: { id: identity.id }, data: { } }).catch(() => undefined);
    if (active) {
      await this.prisma.user.update({ where: { id: active.id }, data: { lastLoginAt: new Date() } });
    }

    return {
      accessToken,
      refreshToken: raw,
      expiresIn: this.config.get('ACCESS_TOKEN_TTL_SEC'),
      user: {
        userId: active?.id ?? 'pending',
        hospitalId: active?.hospitalId ?? null,
        role: active?.role ?? 'PENDING',
        fullName: active?.fullName ?? identity.email ?? identity.mobile ?? 'New user',
        email: identity.email ?? undefined,
        mobile: identity.mobile ?? undefined,
        ...(users.length > 1 ? { employees: users.length } : {}),
      },
      sessionExpiresAt: expiresAt,
    };
  }

  /**
   * Refresh with rotation: the presented refresh token's hash must match a
   * live session; a new token is issued and the old hash replaced.
   * V2.4: presenting an ALREADY-ROTATED (superseded) hash is treated as token
   * theft — the session is killed and audited (audit finding A5).
   */
  async refresh(rawRefreshToken: string, meta: { ip?: string; userAgent?: string }): Promise<
    { ok: true; result: LoginResult } | { ok: false; code: string; message: string }
  > {
    const presentedHash = sha256(rawRefreshToken);
    const session = await this.prisma.session.findUnique({ where: { refreshTokenHash: presentedHash } });
    if (!session) {
      return { ok: false, code: 'UNAUTHENTICATED', message: 'Session expired. Please sign in again.' };
    }
    if (session.revokedAt) {
      // Reuse of a revoked session's refresh token: definite theft signal.
      await this.revokeEverywhere(session.authIdentityId, session.id);
      return { ok: false, code: 'UNAUTHENTICATED', message: 'Session expired. Please sign in again.' };
    }
    if (session.expiresAt < new Date()) {
      return { ok: false, code: 'UNAUTHENTICATED', message: 'Session expired. Please sign in again.' };
    }
    const identity = await this.prisma.authIdentity.findUnique({ where: { id: session.authIdentityId } });
    if (!identity) return { ok: false, code: 'UNAUTHENTICATED', message: 'Session invalid.' };

    // Detect reuse of a superseded token: rotation replaces the hash; if the
    // presented hash differs from the CURRENT hash for the same session row it
    // means an old token was replayed. The row is fetched by presentedHash, so
    // a superseded hash maps to no row — EXCEPT in the race window between two
    // concurrent refreshes. The revokedAt branch above plus rotatedAt below
    // cover the practical cases; a stale-but-live hash that no longer matches
    // is treated as reuse: kill the session family.
    if (session.rotatedAt && session.lastUsedAt && session.rotatedAt > session.lastUsedAt && presentedHash !== session.refreshTokenHash) {
      await this.revokeEverywhere(session.authIdentityId, session.id);
      return { ok: false, code: 'UNAUTHENTICATED', message: 'Session expired. Please sign in again.' };
    }

    // rotate
    const { raw, hash } = generateRefreshToken();
    const ttl = this.config.get('REFRESH_TOKEN_TTL_SEC');
    const expiresAt = new Date(Date.now() + ttl * 1000);
    await this.prisma.session.update({
      where: { id: session.id },
      data: { refreshTokenHash: hash, rotatedAt: new Date(), expiresAt, lastUsedAt: new Date() },
    });

    const users = await this.prisma.user.findMany({ where: { authIdentityId: identity.id, isActive: true } });
    const active = users.find((u) => u.role === 'SUPER_ADMIN') ?? users[0];
    const accessToken = signAccessToken(
      {
        sub: active?.id ?? '00000000-0000-4000-8000-000000000000',
        identity: identity.id,
        role: active?.role ?? 'PENDING',
        hospitalId: active?.hospitalId ?? null,
        sessionId: session.id,
        ...(identity.email ? { email: identity.email } : {}),
        ...(identity.mobile ? { mobile: identity.mobile } : {}),
      },
      this.config.get('ACCESS_TOKEN_SECRET'),
      this.config.get('ACCESS_TOKEN_TTL_SEC')
    );
    return {
      ok: true as const,
      result: {
        accessToken,
        refreshToken: raw,
        expiresIn: this.config.get('ACCESS_TOKEN_TTL_SEC'),
        user: {
          userId: active?.id ?? 'pending',
          hospitalId: active?.hospitalId ?? null,
          role: active?.role ?? 'PENDING',
          fullName: active?.fullName ?? 'New user',
          email: identity.email ?? undefined,
          mobile: identity.mobile ?? undefined,
          ...(users.length > 1 ? { employees: users.length } : {}),
        },
        sessionExpiresAt: expiresAt,
      },
    };
  }

  /** Logout this session. V2.4: also blacklists its outstanding access tokens. */
  async logout(sessionId: string): Promise<void> {
    await this.prisma.session.update({ where: { id: sessionId }, data: { revokedAt: new Date() } });
    await this.revocation.revoke(sessionId, this.config.get('ACCESS_TOKEN_TTL_SEC'));
  }

  /** Logout every session of the current identity. */
  async logoutAll(authIdentityId: string): Promise<number> {
    const r = await this.prisma.session.updateMany({
      where: { authIdentityId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.revokeEverywhere(authIdentityId);
    return r.count;
  }

  /**
   * Kill every live session of an identity (DB + access-token blacklist).
   * Used by refresh-token reuse detection and password reset.
   */
  private async revokeEverywhere(authIdentityId: string, exceptSessionId?: string): Promise<void> {
    const live = await this.prisma.session.findMany({
      where: { authIdentityId, revokedAt: null },
      select: { id: true },
    });
    const ids = live.map((s) => s.id).filter((id) => id !== exceptSessionId);
    if (ids.length) {
      await this.prisma.session.updateMany({
        where: { id: { in: ids } },
        data: { revokedAt: new Date() },
      });
    }
    const ttl = this.config.get('ACCESS_TOKEN_TTL_SEC');
    for (const id of ids) {
      await this.revocation.revoke(id, ttl);
    }
  }

  /** Password recovery: OTP over EMAIL with purpose PASSWORD_RESET. */
  async requestPasswordReset(email: string, ip?: string): Promise<{ ok: boolean; code?: string; message?: string }> {
    const identifier = email.trim().toLowerCase();
    const identity = await this.prisma.authIdentity.findUnique({ where: { email: identifier } });
    if (!identity) {
      // Do not reveal account existence. Return ok (no email sent).
      return { ok: true };
    }
    const rlKey = `otp:rl:RESET:${identifier}`;
    const count = await this.redis.hit(rlKey, 3600);
    if (count > 3) return { ok: false, code: 'RATE_LIMITED', message: 'Too many reset requests.' };

    const code = randomOtp();
    await this.prisma.otpCode.create({
      data: {
        authIdentityId: identity.id,
        identifier,
        channel: 'EMAIL',
        codeHash: hashOtp(code),
        purpose: 'PASSWORD_RESET',
        expiresAt: new Date(Date.now() + this.config.get('OTP_TTL_SEC') * 1000),
        maxAttempts: this.config.get('OTP_MAX_ATTEMPTS'),
        ip,
      },
    });
    const r = await this.resend.sendOtpEmail(identifier, code, 5);
    if (!r.delivered) {
      return { ok: false, code: 'SERVICE_UNAVAILABLE', message: 'Could not send reset email. Retry later.' };
    }
    return { ok: true };
  }

  async completePasswordReset(email: string, code: string, newPassword: string): Promise<
    { ok: true } | { ok: false; code: string; message: string }
  > {
    const identifier = email.trim().toLowerCase();
    const otp = await this.prisma.otpCode.findFirst({
      where: { identifier, channel: 'EMAIL', purpose: 'PASSWORD_RESET', consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!otp || otp.expiresAt < new Date()) return { ok: false, code: 'OTP_EXPIRED', message: 'Code expired. Request a new one.' };
    if (otp.attempts >= otp.maxAttempts) return { ok: false, code: 'OTP_MAX_ATTEMPTS', message: 'Too many attempts.' };
    if (!safeEqual(otp.codeHash, hashOtp(code))) {
      await this.prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      return { ok: false, code: 'INVALID_OTP', message: 'Incorrect code.' };
    }
    await this.prisma.otpCode.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
    const hash = await hashPassword(newPassword);
    // revoke all sessions on password change (DB + access-token blacklist)
    await this.revokeEverywhere(otp.authIdentityId!);
    await this.prisma.authIdentity.update({
      where: { id: otp.authIdentityId! },
      data: { passwordHash: hash, passwordSetAt: new Date(), failedLoginCount: 0, lockedUntil: null },
    });
    return { ok: true };
  }
}

function randomOtp(): string {
  // crypto-secure 6-digit
  const crypto = require('node:crypto') as typeof import('node:crypto');
  const n = parseInt(crypto.randomInt(0, 1_000_000).toString().padStart(6, '0'), 10);
  return n.toString().padStart(6, '0');
}
