import { BlockList, isIP } from "node:net";
import type { FastifyReply, FastifyRequest } from "fastify";
import { PROBLEM_CONTENT_TYPE, problemType } from "../platform/errors/problem.filter";
import { PROBLEM_CODES } from "../platform/errors/codes";

/** A parsed `ADMIN_ALLOWED_CIDRS`; empty means "no restriction". */
export interface CidrList {
  readonly entries: readonly string[];
  /** True when `ip` is inside one of the ranges (always true for an empty list). */
  allows(ip: string): boolean;
}

/** Strips the IPv4-mapped IPv6 prefix Node reports for IPv4 clients on a dual-stack socket. */
function normalise(ip: string): string {
  return ip.startsWith("::ffff:") && isIP(ip.slice(7)) === 4 ? ip.slice(7) : ip;
}

/**
 * Parses `a.b.c.d/n`, a bare address, or an IPv6 range, separated by commas. Throws on anything
 * malformed so a typo fails the boot instead of silently opening or closing the admin listener.
 */
export function parseCidrs(value: string): CidrList {
  const entries = value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const list = new BlockList();
  for (const entry of entries) {
    const [address = "", prefixText] = entry.split("/");
    const family = isIP(address);
    if (family === 0)
      throw new Error(`ADMIN_ALLOWED_CIDRS: "${entry}" is not an IP address or CIDR`);
    const type = family === 4 ? "ipv4" : "ipv6";
    if (prefixText === undefined) {
      list.addAddress(address, type);
      continue;
    }
    const prefix = Number(prefixText);
    if (!/^\d{1,3}$/.test(prefixText) || prefix > (family === 4 ? 32 : 128)) {
      throw new Error(`ADMIN_ALLOWED_CIDRS: "${entry}" has an invalid prefix length`);
    }
    list.addSubnet(address, prefix, type);
  }
  return {
    entries,
    allows(ip: string): boolean {
      if (entries.length === 0) return true;
      const clean = normalise(ip);
      const family = isIP(clean);
      if (family === 0) return false;
      return list.check(clean, family === 4 ? "ipv4" : "ipv6");
    },
  };
}

/**
 * Fastify `onRequest` hook for the admin listener: a client outside `ADMIN_ALLOWED_CIDRS` gets a
 * 403 problem+json before anything else runs (CSRF, sessions, routing). With `trustProxy` on, the
 * address is the first `X-Forwarded-For` hop, so keep the listener on an internal interface behind a
 * proxy you control; a directly reachable listener lets a client spoof the header.
 */
export function ipAllowlistHook(list: CidrList) {
  return (request: FastifyRequest, reply: FastifyReply, done: () => void): void => {
    if (list.allows(request.ip)) return done();
    void reply
      .code(PROBLEM_CODES.IP_NOT_ALLOWED.status)
      .header("content-type", PROBLEM_CONTENT_TYPE)
      .header("cache-control", "no-store")
      .send({
        type: problemType("IP_NOT_ALLOWED"),
        title: PROBLEM_CODES.IP_NOT_ALLOWED.title,
        status: PROBLEM_CODES.IP_NOT_ALLOWED.status,
        code: "IP_NOT_ALLOWED",
        params: {},
        requestId: request.id,
      });
  };
}
