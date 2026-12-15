import {
  BadRequestException, Body, Controller, HttpCode, Param, Post, Req, Res, UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { OtpRequest, OtpVerify, PasswordLogin, PasswordRegister } from '@nutricloud/shared';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { AuthenticatedRequest, RequestWithUser } from '../../common/decorators/current-user.decorator.js';
import { AuthService } from './auth.service.js';
import { SessionCookieService } from './session-cookie.service.js';
import { ZodGoogleLogin } from './dto.js';

@Public()
@ApiTags('auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookies: SessionCookieService
  ) {}

  @Post('otp/request')
  @HttpCode(200)
  @Throttle({ auth: { limit: 10, ttl: 60_000 } })
  requestOtp(@Req() req: Request, @Body(new ZodValidationPipe(OtpRequest)) body: z.infer<typeof OtpRequest>) {
    return this.auth.requestOtp({ identifier: body.identifier, channel: body.channel, ip: req.ip });
  }

  @Post('otp/verify')
  @HttpCode(200)
  async verifyOtp(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body(new ZodValidationPipe(OtpVerify)) body: z.infer<typeof OtpVerify>) {
    const v = await this.auth.verifyOtp({ identifier: body.identifier, channel: body.channel, code: body.code, ip: req.ip });
    if (!v.ok) throw new BadRequestException({ code: v.code, message: v.message });
    const result = await this.auth.issueSession(v.identity, { ip: req.ip, userAgent: ua(req) });
    this.cookies.setRefreshCookie(res, result.refreshToken, result.sessionExpiresAt);
    return { accessToken: result.accessToken, expiresIn: result.expiresIn, user: result.user };
  }

  @Post('login/password')
  @HttpCode(200)
  @Throttle({ auth: { limit: 20, ttl: 60_000 } })
  async loginPassword(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body(new ZodValidationPipe(PasswordLogin)) body: z.infer<typeof PasswordLogin>) {
    const r = await this.auth.loginWithPassword(body.email, body.password, { ip: req.ip, userAgent: ua(req) });
    if (!r.ok) throw new BadRequestException({ code: r.code, message: r.message });
    this.cookies.setRefreshCookie(res, r.result.refreshToken, r.result.sessionExpiresAt);
    return { accessToken: r.result.accessToken, expiresIn: r.result.expiresIn, user: r.result.user };
  }

  @Post('register/password')
  @HttpCode(201)
  @Throttle({ auth: { limit: 10, ttl: 60_000 } })
  async register(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body(new ZodValidationPipe(PasswordRegister)) body: z.infer<typeof PasswordRegister>) {
    const r = await this.auth.registerWithPassword(body);
    if (!r.ok) throw new BadRequestException({ code: r.code, message: r.message });
    this.cookies.setRefreshCookie(res, r.result.refreshToken, r.result.sessionExpiresAt);
    return { accessToken: r.result.accessToken, expiresIn: r.result.expiresIn, user: r.result.user };
  }

  @Post('login/google')
  @HttpCode(200)
  @Throttle({ auth: { limit: 20, ttl: 60_000 } })
  async loginGoogle(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body(new ZodValidationPipe(ZodGoogleLogin)) body: { idToken: string }) {
    const r = await this.auth.loginWithGoogle(body.idToken, { ip: req.ip, userAgent: ua(req) });
    if (!r.ok) throw new BadRequestException({ code: r.code, message: r.message });
    this.cookies.setRefreshCookie(res, r.result.refreshToken, r.result.sessionExpiresAt);
    return { accessToken: r.result.accessToken, expiresIn: r.result.expiresIn, user: r.result.user };
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: { refreshToken?: string }) {
    const raw = this.cookies.readRefreshCookie(req) ?? body?.refreshToken;
    if (!raw) throw new BadRequestException({ code: 'UNAUTHENTICATED', message: 'No refresh token.' });
    const r = await this.auth.refresh(raw, { ip: req.ip, userAgent: ua(req) });
    if (!r.ok) {
      this.cookies.clearRefreshCookie(res);
      throw new BadRequestException({ code: r.code, message: r.message });
    }
    this.cookies.setRefreshCookie(res, r.result.refreshToken, r.result.sessionExpiresAt);
    return { accessToken: r.result.accessToken, expiresIn: r.result.expiresIn, user: r.result.user };
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request & { user?: AuthenticatedRequest }, @Res({ passthrough: true }) res: Response) {
    if (req.user?.sessionId) {
      await this.auth.logout(req.user.sessionId);
    }
    this.cookies.clearRefreshCookie(res);
    return { loggedOut: true };
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout-all')
  @HttpCode(200)
  async logoutAll(@Req() req: Request & { user?: AuthenticatedRequest }, @Res({ passthrough: true }) res: Response) {
    let sessionsRevoked = 0;
    if (req.user) {
      sessionsRevoked = await this.auth.logoutAll(req.user.authIdentityId);
    }
    this.cookies.clearRefreshCookie(res);
    return { loggedOut: true, sessionsRevoked };
  }

  @Post('password/forgot')
  @HttpCode(200)
  @Throttle({ auth: { limit: 5, ttl: 60_000 } })
  forgot(@Req() req: Request, @Body(new ZodValidationPipe(z.object({ email: z.string().email() }))) body: { email: string }) {
    return this.auth.requestPasswordReset(body.email, req.ip);
  }

  @Post('password/reset')
  @HttpCode(200)
  reset(@Body(new ZodValidationPipe(z.object({ email: z.string().email(), code: z.string().regex(/^\d{6}$/), newPassword: z.string().min(8).max(128) }))) body: { email: string; code: string; newPassword: string }) {
    return this.auth.completePasswordReset(body.email, body.code, body.newPassword);
  }
}

function ua(req: Request): string | undefined {
  const h = req.headers?.['user-agent'];
  return typeof h === 'string' ? h : undefined;
}
