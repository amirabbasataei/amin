import type { INestApplication } from "@nestjs/common";
import { z, type ZodType } from "zod";
import { PROBLEM_CODES, type ProblemCode } from "../errors/codes";
import { CSRF_HEADER, IDEMPOTENCY_HEADER, SAFE_METHODS, STEP_UP_META } from "../http/decorators";
import { listRoutes, type RouteInfo } from "./routes";

export type Json = Record<string, unknown>;

export interface OpenApiOptions {
  title: string;
  description: string;
  version: string;
  /**
   * Name of the session cookie. When set, every route that is not `@Public()` is documented as needing
   * it (`security` and a 401 response). Both documents set it.
   */
  sessionCookie?: string;
}

const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.enum(Object.keys(PROBLEM_CODES) as [ProblemCode, ...ProblemCode[]]),
  params: z.record(z.string(), z.unknown()),
  requestId: z.string(),
});

function jsonSchema(schema: ZodType, io: "input" | "output"): Json {
  const out = z.toJSONSchema(schema, { io, unrepresentable: "any" }) as Json;
  delete out.$schema;
  return out;
}

function parametersFrom(schema: ZodType, where: "path" | "query"): Json[] {
  const js = jsonSchema(schema, "input");
  const properties = (js.properties ?? {}) as Record<string, Json>;
  const required = new Set((js.required ?? []) as string[]);
  return Object.entries(properties).map(([name, s]) => ({
    name,
    in: where,
    required: where === "path" ? true : required.has(name),
    schema: s,
  }));
}

const problemRef = (description: string): Json => ({
  description,
  content: { "application/problem+json": { schema: { $ref: "#/components/schemas/Problem" } } },
});

function operationId(route: RouteInfo): string {
  const controller = route.controller.replace(/Controller$/, "");
  return `${controller.charAt(0).toLowerCase()}${controller.slice(1)}_${route.handler}`;
}

function operation(route: RouteInfo, options: OpenApiOptions): Json {
  const meta = route.endpoint;
  const safe = SAFE_METHODS.has(route.method);
  const parameters: Json[] = [];
  if (meta?.params) parameters.push(...parametersFrom(meta.params, "path"));
  if (meta?.query) parameters.push(...parametersFrom(meta.query, "query"));
  if (!safe && !route.skipCsrfReason) {
    parameters.push({ $ref: "#/components/parameters/CsrfToken" });
  }
  if (route.mutation) parameters.push({ $ref: "#/components/parameters/IdempotencyKey" });

  const successStatus =
    meta?.response?.status ?? route.httpCode ?? (route.method === "POST" ? 201 : 200);
  const success: Json = { description: meta?.response?.description ?? "Success" };
  if (meta?.response?.schema) {
    success.content = {
      "application/json": { schema: jsonSchema(meta.response.schema, "output") },
    };
  }

  const responses: Record<string, Json> = { [String(successStatus)]: success };
  if (meta?.params || meta?.query || meta?.body || route.mutation) {
    responses["400"] = problemRef(
      "Validation failed (`VALIDATION`) or a required header is missing",
    );
  }
  if (!safe && !route.skipCsrfReason) responses["403"] = problemRef("CSRF check failed");
  if (route.mutation) {
    responses["409"] = problemRef(
      "Idempotency key reused with a different request, or still in progress",
    );
  }
  const needsSession = options.sessionCookie !== undefined && !route.publicReason;
  if (needsSession) responses["401"] = problemRef("No valid session (`UNAUTHENTICATED`)");
  responses["429"] = problemRef("Rate limited");
  responses["500"] = problemRef("Unexpected error");

  const op: Json = {
    operationId: operationId(route),
    summary: meta?.summary ?? `${route.method} ${route.path}`,
    tags: meta?.tags ?? [route.path.split("/").filter(Boolean)[0] ?? "root"],
    responses,
  };
  if (parameters.length > 0) op.parameters = parameters;
  if (needsSession) op.security = [{ sessionCookie: [] }];
  const stepUp = route.meta(STEP_UP_META);
  if (typeof stepUp === "string") {
    op["x-step-up"] = stepUp;
    responses["401"] = problemRef(
      "No valid session (`UNAUTHENTICATED`), or a fresh OTP/passkey check is missing (`STEP_UP_REQUIRED`, `params.purpose` and `params.methods`)",
    );
  }
  if (meta?.body) {
    op.requestBody = {
      required: true,
      content: { "application/json": { schema: jsonSchema(meta.body, "input") } },
    };
  }
  return op;
}

/**
 * Builds the OpenAPI 3.1 document for one app from the same zod schemas that validate requests
 * (DEVELOPMENT_PLAN.md D10). Output is deterministic (routes sorted), so it can be committed and
 * diffed in CI.
 */
export function buildOpenApi(app: INestApplication, options: OpenApiOptions): Json {
  const paths: Record<string, Record<string, Json>> = {};
  for (const route of listRoutes(app)) {
    (paths[route.path] ??= {})[route.method.toLowerCase()] = operation(route, options);
  }
  const securitySchemes = options.sessionCookie
    ? {
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: options.sessionCookie,
          description:
            "Opaque session id set at sign-in (HttpOnly, SameSite=Strict). Browsers send it by themselves; front-ends never read it.",
        },
      }
    : undefined;
  return {
    openapi: "3.1.0",
    info: { title: options.title, description: options.description, version: options.version },
    paths,
    components: {
      ...(securitySchemes ? { securitySchemes } : {}),
      schemas: { Problem: jsonSchema(problemSchema, "output") },
      parameters: {
        CsrfToken: {
          name: CSRF_HEADER,
          in: "header",
          required: true,
          description: "Token from `GET /csrf`, sent with every non-GET request.",
          schema: { type: "string" },
        },
        IdempotencyKey: {
          name: IDEMPOTENCY_HEADER,
          in: "header",
          required: true,
          description:
            "A fresh UUID v4 per user intent. A repeat with the same body replays the first response (`Idempotent-Replayed: true`).",
          schema: { type: "string", format: "uuid" },
        },
      },
    },
  };
}
