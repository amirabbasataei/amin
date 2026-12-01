import { SetMetadata } from "@nestjs/common";
import type { ZodType } from "zod";

/**
 * Route metadata. One declaration feeds three things: request validation (the validation
 * interceptor), the OpenAPI document (`platform/openapi`), and the idempotency / CSRF rules.
 */
export interface EndpointMeta {
  summary: string;
  tags?: string[];
  /** Path parameters (an object schema whose keys are the `:names` in the route). */
  params?: ZodType;
  query?: ZodType;
  body?: ZodType;
  /** Success response, documented only (not enforced). Defaults to 200 with no body schema. */
  response?: { status?: number; description?: string; schema?: ZodType };
}

export const ENDPOINT_META = "amin:endpoint";
export const MUTATION_META = "amin:mutation";
export const NO_IDEMPOTENCY_META = "amin:no-idempotency";
export const SKIP_CSRF_META = "amin:skip-csrf";

/** Validates and documents a route. */
export const Endpoint = (meta: EndpointMeta) => SetMetadata(ENDPOINT_META, meta);

/** A state-changing route: requires an `Idempotency-Key` header and stores/replays the response. */
export const Mutation = () => SetMetadata(MUTATION_META, true);

/**
 * Explicitly opts a non-GET route out of HTTP idempotency (logout, CSRF-less webhooks, ...).
 * The reason is mandatory so the exception is visible in review.
 */
export const NoIdempotency = (reason: string) => SetMetadata(NO_IDEMPOTENCY_META, reason);

/**
 * Opts a route out of the CSRF check. Only for server-to-server callers that don't use cookies
 * (PSP callbacks, provider webhooks), which authenticate by other means. The reason is mandatory.
 */
export const SkipCsrf = (reason: string) => SetMetadata(SKIP_CSRF_META, reason);

export const PUBLIC_META = "amin:public";

/**
 * Opts a route out of the customer session guard, which otherwise answers 401 to every request
 * without a valid session (deny by default). Only for routes that must work signed out: health,
 * CSRF, the sign-in flow. The reason is mandatory so the exception is visible in review.
 */
export const Public = (reason: string) => SetMetadata(PUBLIC_META, reason);

/** Set by `@RequireStepUp(purpose)` (identity): the route needs a fresh OTP or passkey check. */
export const STEP_UP_META = "amin:step-up";

export const IDEMPOTENCY_HEADER = "idempotency-key";
export const REQUEST_ID_HEADER = "x-request-id";
export const CSRF_HEADER = "x-csrf-token";
export const SAFE_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);
