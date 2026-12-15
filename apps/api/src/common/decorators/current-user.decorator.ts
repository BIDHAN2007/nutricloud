import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface AuthenticatedRequest {
  userId: string; // User.id (tenant user row)
  authIdentityId: string;
  role: string;
  hospitalId: string | null; // null = SUPER_ADMIN (platform level)
  sessionId: string;
  email?: string;
  mobile?: string;
  permissions: string[];
}

/**
 * Fastify/Express request augmented by auth. Stored under `req.user`.
 */
export interface RequestWithUser extends Record<string, unknown> {
  user?: AuthenticatedRequest;
  headers: Record<string, string | string[] | undefined>;
  ip?: string;
  get(header: string): string | undefined;
}

export const CurrentUser = createParamDecorator(
  (data: keyof AuthenticatedRequest | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser & { user?: AuthenticatedRequest }>();
    const user = request.user;
    if (!user) return null;
    return data ? user[data] : user;
  }
);
