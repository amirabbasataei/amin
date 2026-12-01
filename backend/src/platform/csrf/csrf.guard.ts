import { type CanActivate, type ExecutionContext, Inject, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { FastifyRequest } from "fastify";
import { SAFE_METHODS, SKIP_CSRF_META } from "../http/decorators";
import { CsrfService } from "./csrf.service";

/** Global guard: every non-GET request needs a valid Origin and CSRF token unless `@SkipCsrf()`. */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(CsrfService) private readonly csrf: CsrfService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    if (SAFE_METHODS.has(request.method)) return true;
    const skipped = this.reflector.getAllAndOverride<string | undefined>(SKIP_CSRF_META, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skipped) return true;
    this.csrf.assertValid(request);
    return true;
  }
}
