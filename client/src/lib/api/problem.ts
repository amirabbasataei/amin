import type { PublicComponents } from "@amin/contracts";
import { z } from "zod";

/** Every code the public API can answer with (generated from the backend's catalog). */
export type ApiProblemCode = PublicComponents["schemas"]["Problem"]["code"];
/** Codes the browser itself produces when there is no usable answer from the server. */
export type ClientProblemCode = "NETWORK" | "TIMEOUT" | "UNKNOWN";

/**
 * An RFC 9457 problem+json answer, or a failure to get one. The message is the code only: server titles are
 * English and never shown, and nothing from the body reaches a log through it. Persian copy for a code lives
 * in `features/operations/problem-messages.ts` (money flows, three parts) and `features/errors/problem-text.ts`
 * (everything else, one sentence).
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiProblemCode | ClientProblemCode;
  readonly params: Readonly<Record<string, unknown>>;
  readonly requestId: string | undefined;

  constructor(
    status: number,
    code: ApiProblemCode | ClientProblemCode,
    params: Record<string, unknown> = {},
    requestId?: string,
  ) {
    super(code);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.params = params;
    this.requestId = requestId;
  }
}

const problemShape = z.object({
  code: z.string().min(1),
  params: z.record(z.string(), z.unknown()).optional(),
  requestId: z.string().optional(),
});

/** Turns the parsed body of a failed response into an `ApiError`; an unreadable body becomes `UNKNOWN`. */
export function problemToError(status: number, body: unknown, headerRequestId?: string | null) {
  const parsed = problemShape.safeParse(body);
  if (!parsed.success) {
    return new ApiError(status, "UNKNOWN", {}, headerRequestId ?? undefined);
  }
  const { code, params, requestId } = parsed.data;
  return new ApiError(
    status,
    code as ApiProblemCode,
    params ?? {},
    requestId ?? headerRequestId ?? undefined,
  );
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;

/** There is no session (any more): the browser must send the customer to sign in. */
export function isSessionLost(e: unknown): e is ApiError {
  return isApiError(e) && e.status === 401 && e.code === "UNAUTHENTICATED";
}

/** No usable answer arrived, so a read may be tried again by itself. */
export const isTransient = (e: unknown): boolean =>
  isApiError(e) && (e.code === "NETWORK" || e.code === "TIMEOUT");
