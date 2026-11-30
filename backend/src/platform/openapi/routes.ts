import { HTTP_CODE_METADATA, METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { RequestMethod, type INestApplication, type Type } from "@nestjs/common";
import { ModulesContainer } from "@nestjs/core";
import {
  ENDPOINT_META,
  MUTATION_META,
  NO_IDEMPOTENCY_META,
  PUBLIC_META,
  SAFE_METHODS,
  SKIP_CSRF_META,
  type EndpointMeta,
} from "../http/decorators";

export interface RouteInfo {
  method: string;
  /** OpenAPI-style path, e.g. `/me/sessions/{id}`. */
  path: string;
  controller: string;
  handler: string;
  endpoint: EndpointMeta | undefined;
  mutation: boolean;
  noIdempotencyReason: string | undefined;
  skipCsrfReason: string | undefined;
  /** Set by `@Public(reason)`: the route works without a customer session. */
  publicReason: string | undefined;
  httpCode: number | undefined;
  /** Any other route metadata by key (handler first, then controller); for access-rule tests. */
  meta(key: string): unknown;
}

const METHOD_NAMES: Record<number, string> = {
  [RequestMethod.GET]: "GET",
  [RequestMethod.POST]: "POST",
  [RequestMethod.PUT]: "PUT",
  [RequestMethod.DELETE]: "DELETE",
  [RequestMethod.PATCH]: "PATCH",
  [RequestMethod.HEAD]: "HEAD",
  [RequestMethod.OPTIONS]: "OPTIONS",
};

function joinPath(...parts: string[]): string {
  const joined = parts
    .flatMap((p) => p.split("/"))
    .filter(Boolean)
    .map((seg) => seg.replace(/^:(\w+)$/, "{$1}"))
    .join("/");
  return `/${joined}`;
}

/** Every HTTP route registered in an app's module graph, in a stable order. */
export function listRoutes(app: INestApplication): RouteInfo[] {
  const routes: RouteInfo[] = [];
  const seen = new Set<Type>();
  for (const module of app.get(ModulesContainer).values()) {
    for (const wrapper of module.controllers.values()) {
      const controller = wrapper.metatype as Type | null;
      if (!controller || seen.has(controller)) continue;
      seen.add(controller);
      const base = Reflect.getMetadata(PATH_METADATA, controller) as string | string[] | undefined;
      const basePath = Array.isArray(base) ? (base[0] ?? "") : (base ?? "");

      for (const name of Object.getOwnPropertyNames(controller.prototype)) {
        const handler = controller.prototype[name] as (...args: unknown[]) => unknown;
        if (name === "constructor" || typeof handler !== "function") continue;
        const method = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
        if (method === undefined) continue;
        const sub = Reflect.getMetadata(PATH_METADATA, handler) as string | string[] | undefined;
        const subPath = Array.isArray(sub) ? (sub[0] ?? "") : (sub ?? "");
        const get = <T>(key: string) =>
          (Reflect.getMetadata(key, handler) ?? Reflect.getMetadata(key, controller)) as
            T | undefined;
        routes.push({
          method: METHOD_NAMES[method] ?? "GET",
          path: joinPath(basePath, subPath),
          controller: controller.name,
          handler: name,
          endpoint: get<EndpointMeta>(ENDPOINT_META),
          mutation: get<boolean>(MUTATION_META) === true,
          noIdempotencyReason: get<string>(NO_IDEMPOTENCY_META),
          skipCsrfReason: get<string>(SKIP_CSRF_META),
          publicReason: get<string>(PUBLIC_META),
          httpCode: Reflect.getMetadata(HTTP_CODE_METADATA, handler) as number | undefined,
          meta: (key: string) => get<unknown>(key),
        });
      }
    }
  }
  return routes.sort((a, b) => `${a.path} ${a.method}`.localeCompare(`${b.path} ${b.method}`));
}

/**
 * Rules every route must follow (DEVELOPMENT_PLAN.md section 8): a state-changing route is either a
 * `@Mutation()` (idempotent) or carries an explicit `@NoIdempotency(reason)`, and every route is
 * documented with `@Endpoint()` so it reaches the contract. Returns human-readable violations.
 */
export function routeViolations(routes: RouteInfo[]): string[] {
  const out: string[] = [];
  for (const r of routes) {
    const id = `${r.method} ${r.path} (${r.controller}.${r.handler})`;
    if (!r.endpoint) out.push(`${id}: missing @Endpoint()`);
    if (!SAFE_METHODS.has(r.method) && !r.mutation && !r.noIdempotencyReason) {
      out.push(`${id}: state-changing route needs @Mutation() or @NoIdempotency(reason)`);
    }
    if (r.mutation && SAFE_METHODS.has(r.method)) out.push(`${id}: @Mutation() on a safe method`);
  }
  return out;
}
