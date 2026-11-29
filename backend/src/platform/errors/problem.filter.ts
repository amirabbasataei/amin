import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException } from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import { PROBLEM_CODES, type ProblemCode } from "./codes";
import { DomainError, type ProblemParams } from "./domain-error";

/** RFC 9457 body, plus the machine-readable `code`/`params` the front-ends translate. */
export interface Problem {
  type: string;
  title: string;
  status: number;
  code: ProblemCode;
  params: ProblemParams;
  requestId: string;
}

export const PROBLEM_CONTENT_TYPE = "application/problem+json; charset=utf-8";

export function problemType(code: ProblemCode): string {
  return `urn:amin:problem:${code.toLowerCase().replaceAll("_", "-")}`;
}

const STATUS_TO_CODE: Record<number, ProblemCode> = {
  400: "BAD_REQUEST",
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  429: "RATE_LIMITED",
  501: "NOT_IMPLEMENTED",
};

function statusOf(error: unknown): number | undefined {
  const e = error as { statusCode?: unknown; status?: unknown } | null;
  const s = e?.statusCode ?? e?.status;
  return typeof s === "number" && s >= 400 && s < 600 ? s : undefined;
}

/**
 * Maps anything thrown to a Problem. Domain errors keep their catalog code; framework and Fastify
 * errors (404 on an unknown route, malformed JSON, payload too large, ...) are translated by status;
 * everything else is an opaque 500 so internals never leak.
 */
export function toProblem(error: unknown, requestId: string): Problem {
  if (error instanceof DomainError) {
    return {
      type: problemType(error.code),
      title: PROBLEM_CODES[error.code].title,
      status: error.status,
      code: error.code,
      params: error.params,
      requestId,
    };
  }
  const status = error instanceof HttpException ? error.getStatus() : statusOf(error);
  if (status !== undefined && status < 500) {
    const code = STATUS_TO_CODE[status] ?? "BAD_REQUEST";
    return {
      type: problemType(code),
      title: PROBLEM_CODES[code].title,
      status,
      code,
      params: {},
      requestId,
    };
  }
  return {
    type: problemType("INTERNAL"),
    title: PROBLEM_CODES.INTERNAL.title,
    status: 500,
    code: "INTERNAL",
    params: {},
    requestId,
  };
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();
    const problem = toProblem(exception, request.id);

    if (problem.status >= 500) {
      request.log.error({ err: exception, requestId: problem.requestId }, "unhandled error");
    } else {
      request.log.debug({ code: problem.code, requestId: problem.requestId }, "request refused");
    }

    const retryAfter = problem.params.retryAfterSeconds;
    if (typeof retryAfter === "number") void reply.header("retry-after", String(retryAfter));
    void reply
      .status(problem.status)
      .header("content-type", PROBLEM_CONTENT_TYPE)
      .header("x-request-id", request.id)
      .send(JSON.stringify(problem));
  }
}
