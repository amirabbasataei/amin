import type { FastifyRequest } from "fastify";
import type { UserRow } from "./identity.service";
import type { UserView } from "./identity.schemas";

/** Who and from where, for audit entries and the session list. */
export function originOf(req: FastifyRequest) {
  return {
    ip: req.ip,
    userAgent: req.headers["user-agent"] ?? null,
    requestId: req.id,
  };
}

export function toUserView(user: UserRow): UserView {
  return {
    id: user.id,
    phone: user.phone_e164,
    fullName: user.full_name,
    kycLevel: user.kyc_level,
  };
}
