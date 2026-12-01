import {
  type CallHandler,
  type ExecutionContext,
  Inject,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import { HTTP_CODE_METADATA } from "@nestjs/common/constants";
import { Reflector } from "@nestjs/core";
import type { FastifyReply, FastifyRequest } from "fastify";
import { defer, from, mergeMap, of, type Observable } from "rxjs";
import { catchError } from "rxjs/operators";
import { DomainError, ValidationError } from "../errors/domain-error";
import { IDEMPOTENCY_HEADER, MUTATION_META } from "../http/decorators";
import { httpRequestHash, IdempotencyService } from "./idempotency.service";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** What the session guards (Phase 6 customers, Phase 7 staff) attach to the request. */
export interface RequestPrincipal {
  /** `owners.id` of the signed-in customer (the user's own owner row, or the org they act for). */
  ownerId?: string;
  /** `staff_users.id` of the signed-in staff member (admin listener only). */
  staffId?: string;
}

/**
 * Who an idempotency key belongs to: the customer's owner, a staff member, or `anon` for routes with
 * no session. The prefix keeps the three namespaces apart, so one caller can never replay another's response.
 */
export function idempotencyScope(request: FastifyRequest): string {
  const { ownerId, staffId } = request as FastifyRequest & RequestPrincipal;
  if (ownerId) return `owner:${ownerId}`;
  if (staffId) return `staff:${staffId}`;
  return "anon";
}

/**
 * On `@Mutation()` routes: requires an `Idempotency-Key` (UUID v4), runs the handler once per key
 * and replays the stored response for a repeat with `Idempotent-Replayed: true`.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const isMutation = this.reflector.getAllAndOverride<boolean | undefined>(MUTATION_META, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!isMutation) return next.handle();

    const http = context.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();

    const header = request.headers[IDEMPOTENCY_HEADER];
    if (typeof header !== "string") throw new DomainError("IDEMPOTENCY_KEY_REQUIRED");
    if (!UUID_V4.test(header)) {
      throw new ValidationError([
        {
          path: `header.${IDEMPOTENCY_HEADER}`,
          code: "invalid_format",
          message: "Idempotency-Key must be a UUID v4",
        },
      ]);
    }
    const key = header.toLowerCase();
    const scope = idempotencyScope(request);
    const hash = httpRequestHash(request.method, request.url, request.body);
    const successStatus =
      this.reflector.get<number | undefined>(HTTP_CODE_METADATA, context.getHandler()) ??
      (request.method === "POST" ? 201 : 200);

    return defer(() => from(this.idempotency.begin(scope, key, hash))).pipe(
      mergeMap((begun): Observable<unknown> => {
        if (begun.kind === "replay") {
          void reply.header("idempotent-replayed", "true");
          return of(begun.body);
        }
        return next.handle().pipe(
          mergeMap(async (body: unknown) => {
            await this.idempotency.complete(scope, key, successStatus, body);
            return body;
          }),
          catchError(async (err: unknown) => {
            await this.idempotency.abandon(scope, key);
            throw err;
          }),
        );
      }),
    );
  }
}
