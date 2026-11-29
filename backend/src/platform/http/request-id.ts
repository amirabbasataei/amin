import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";

const ACCEPTED = /^[A-Za-z0-9._-]{1,64}$/;

/**
 * Honours an incoming `x-request-id` when it is short and made only of safe characters (so it can't
 * smuggle newlines or markup into logs), otherwise mints a UUID.
 */
export function generateRequestId(req: IncomingMessage): string {
  const incoming = req.headers["x-request-id"];
  if (typeof incoming === "string" && ACCEPTED.test(incoming)) return incoming;
  return randomUUID();
}
