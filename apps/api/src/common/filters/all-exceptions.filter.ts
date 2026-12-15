import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Inject, Logger } from '@nestjs/common';
import { ERROR_CODES } from '@nutricloud/shared';
import type { Response } from 'express';

/**
 * Global exception filter: every error leaves the API as a standardized envelope.
 * Unknown 500s are logged with a request id; internals never leak to clients.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Record<string, unknown>>();
    const headers = (req as { headers?: Record<string, unknown> }).headers ?? {};
    const requestId = (headers['x-request-id'] as string) || randomId();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      let code: string = ERROR_CODES.INTERNAL;
      let message = exception.message;
      let details: unknown;
      if (typeof body === 'object' && body !== null) {
        const b = body as Record<string, unknown>;
        code = ((b.code as string) ?? mapStatusToCode(status)) as string;
        message = (b.message as string) ?? exception.message;
        details = b.details;
        if (Array.isArray(b.message)) {
          // class-validator shape
          code = ERROR_CODES.VALIDATION;
          message = 'Validation failed';
          details = b.message;
        }
      }
      res.status(status).json({
        success: false,
        error: { code, message, ...(details !== undefined ? { details } : {}) },
        ...(process.env.NODE_ENV !== 'test' ? {} : {}),
      });
      return;
    }

    const message = exception instanceof Error ? exception.message : 'Internal error';
    this.logger.error(`Unhandled error [${requestId}] ${req.method} ${String(req.url)}: ${message}`, exception instanceof Error ? exception.stack : undefined);
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      success: false,
      error: {
        code: ERROR_CODES.INTERNAL,
        message: 'Internal server error',
        details: process.env.NODE_ENV === 'development' ? message : undefined,
      },
    });
  }
}

function mapStatusToCode(status: number): string {
  switch (status) {
    case 401: return ERROR_CODES.UNAUTHENTICATED;
    case 403: return ERROR_CODES.FORBIDDEN;
    case 404: return ERROR_CODES.NOT_FOUND;
    case 409: return ERROR_CODES.CONFLICT;
    case 429: return ERROR_CODES.RATE_LIMITED;
    default: return ERROR_CODES.INTERNAL;
  }
}

function randomId(): string {
  return Math.random().toString(36).slice(2, 10);
}
