import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { map, Observable } from 'rxjs';
import { ok, type ApiMeta, type ApiSuccess } from '@nutricloud/shared';

/**
 * Wraps successful handler results into { success: true, data, meta? }.
 * Handlers return raw data (+ optional meta via helper); the interceptor
 * normalizes so error paths (filter) and success paths share one envelope.
 */
@Injectable()
export class TransformInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<ApiSuccess<unknown>> {
    return next.handle().pipe(
      map((data) => {
        if (data && typeof data === 'object' && 'success' in (data as object)) {
          return data as ApiSuccess<unknown>;
        }
        if (data && typeof data === 'object' && 'data' in (data as object) && 'meta' in (data as object)) {
          const wrapped = data as { data: unknown; meta: ApiMeta };
          return ok(wrapped.data, wrapped.meta);
        }
        return ok(data);
      })
    );
  }
}
