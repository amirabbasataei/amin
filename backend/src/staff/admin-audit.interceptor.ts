import {
  type CallHandler,
  type ExecutionContext,
  Inject,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import { catchError, from, mergeMap, type Observable, throwError } from "rxjs";
import { AuditService } from "../audit/audit.service";
import { DomainError } from "../platform/errors/domain-error";

/**
 * Writes one `audit_log` row (actor = the staff member) for every admin request that reaches a handler:
 * `admin.request` with the method and route pattern as the target, the path parameters (ids and
 * references, so a read of a customer names the customer) and the outcome (`ok`, or the error code). It
 * never records the body, the query string or the response, because those can hold passwords, recovery
 * codes or customer data; handlers that change something write their own before/after entry in the same
 * transaction as the change. Never put personal data in a path parameter.
 *
 * What is not written here: requests with no signed-in member (the sign-in routes audit themselves, health
 * and CSRF are noise), guard refusals (the guard audits those as `admin.denied`), and requests the
 * validation or idempotency interceptors answer before the handler runs (a replay repeats a request that
 * was audited the first time). If the audit write itself fails the request fails: an action must not go
 * unrecorded.
 */
@Injectable()
export class AdminAuditInterceptor implements NestInterceptor {
  constructor(@Inject(AuditService) private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const staff = request.staff;
    if (!staff?.verified) return next.handle();

    // The path parameters are ids and references: they say *whose* record was read or changed, which the route
    // pattern alone does not.
    const params = request.params as Record<string, unknown> | undefined;
    const named = params && Object.keys(params).length > 0 ? { params: { ...params } } : {};

    const write = (outcome: string) =>
      this.audit.record({
        actor: { kind: "staff", id: staff.staffId },
        action: "admin.request",
        target: {
          kind: "route",
          id: `${request.method} ${request.routeOptions.url ?? request.url.split("?", 1)[0]}`,
        },
        after: { outcome, role: staff.roleId, sessionId: staff.sessionId, ...named },
        ip: request.ip,
        userAgent: request.headers["user-agent"] ?? null,
        requestId: request.id,
      });

    return next.handle().pipe(
      mergeMap((body: unknown) => from(write("ok").then(() => body))),
      catchError((err: unknown) =>
        from(write(err instanceof DomainError ? err.code : "INTERNAL")).pipe(
          mergeMap(() => throwError(() => err)),
        ),
      ),
    );
  }
}
