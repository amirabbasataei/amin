import {
  type CallHandler,
  type ExecutionContext,
  Inject,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { FastifyRequest } from "fastify";
import type { Observable } from "rxjs";
import { z, type ZodType } from "zod";
import { ValidationError, type ValidationIssue } from "../errors/domain-error";
import { ENDPOINT_META, type EndpointMeta } from "./decorators";

export function toIssues(where: string, error: z.ZodError): ValidationIssue[] {
  return error.issues.map((i) => ({
    path: [where, ...i.path.map(String)].join("."),
    code: i.code,
    message: i.message,
  }));
}

/**
 * Parses `params`, `query` and `body` against the schemas declared with `@Endpoint()`, and replaces
 * them with the parsed values so handlers only ever see validated data. Any failure is one
 * `400 VALIDATION` listing every bad field. It runs before the idempotency interceptor, so an invalid
 * request never consumes a key.
 */
@Injectable()
export class ValidationInterceptor implements NestInterceptor {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.getAllAndOverride<EndpointMeta | undefined>(ENDPOINT_META, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!meta) return next.handle();

    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const issues: ValidationIssue[] = [];
    const check = (where: "params" | "query" | "body", schema: ZodType | undefined) => {
      if (!schema) return;
      const result = schema.safeParse(request[where]);
      if (result.success) (request as unknown as Record<string, unknown>)[where] = result.data;
      else issues.push(...toIssues(where, result.error));
    };
    check("params", meta.params);
    check("query", meta.query);
    check("body", meta.body);

    if (issues.length > 0) throw new ValidationError(issues);
    return next.handle();
  }
}
