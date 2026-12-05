import type { Page, Route } from "@playwright/test";
import {
  adminTransaction,
  DISPUTE_ID,
  disputeDetail,
  disputeSummary,
  TX_REF,
  USER_ID,
  userDetail,
  userListItem,
} from "../src/test/fixtures";

/**
 * Network fixtures for the browser tests: the admin API at http://localhost:4001 is answered from here.
 * Only test files import this; nothing of it ships. Cookies are not needed because the fake decides
 * from its own state whether "the session" is signed in.
 */
export const API = "http://localhost:4001";
const ORIGIN = "http://localhost:3200";

const CORS = {
  "access-control-allow-origin": ORIGIN,
  "access-control-allow-credentials": "true",
  "access-control-allow-headers": "content-type, x-csrf-token, idempotency-key",
  "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "access-control-expose-headers": "x-request-id, idempotent-replayed",
};

export interface Staff {
  id: string;
  login: string;
  fullName: string;
  roleId: string;
  status: "active" | "disabled";
  mustChangePassword: boolean;
  totpEnrolled: boolean;
  createdAt: string;
}

export const superAdmin = {
  id: "11111111-1111-4111-8111-111111111111",
  login: "admin@example.org",
  fullName: "مدیر آزمایشی",
  roleId: "super_admin",
  permissions: ["staff.manage"],
  mustChangePassword: false,
  session: {
    id: "22222222-2222-4222-8222-222222222222",
    startedAt: "2026-11-30T08:00:00.000Z",
    absoluteExpiresAt: "2026-11-30T16:00:00.000Z",
    idleTimeoutSeconds: 900,
    reauthSecondsLeft: 0,
  },
};

export const supportMember = {
  ...superAdmin,
  id: "33333333-3333-4333-8333-333333333333",
  login: "support1@example.org",
  fullName: "علی پشتیبان",
  roleId: "support",
  permissions: [
    "users.read",
    "users.sessions.revoke",
    "tx.read",
    "disputes.read",
    "disputes.manage",
  ],
};

export const complianceMember = {
  ...superAdmin,
  id: "44444444-1111-4111-8111-444444444444",
  login: "compliance1@example.org",
  fullName: "مریم انطباق",
  roleId: "compliance",
  permissions: ["users.read", "users.pii.reveal", "users.sessions.revoke", "audit.read"],
};

export const ROLES = {
  roles: [
    { id: "support", nameFa: "پشتیبانی", nameEn: "Support", permissions: ["users.read"] },
    { id: "auditor", nameFa: "حسابرس", nameEn: "Auditor", permissions: ["audit.read"] },
    {
      id: "super_admin",
      nameFa: "مدیر سیستم",
      nameEn: "Super admin",
      permissions: ["staff.manage"],
    },
  ],
};

export interface FakeState {
  /** The member the next `GET /admin/me` returns once the sign-in steps are done; `null` = no session. */
  signedInAs: typeof superAdmin | null;
  /** What `POST /admin/auth/login` answers with. */
  next: "totp" | "enroll";
  /** After login and before the code step, `/admin/me` answers 401 TOTP_REQUIRED. */
  partial: boolean;
  staff: Staff[];
  member: typeof superAdmin;
  calls: { method: string; path: string; body: unknown }[];
}

export function newState(member: typeof superAdmin, over: Partial<FakeState> = {}): FakeState {
  return {
    signedInAs: null,
    next: "totp",
    partial: false,
    staff: [],
    member,
    calls: [],
    ...over,
  };
}

const problem = (status: number, code: string) => ({
  status,
  contentType: "application/problem+json",
  body: JSON.stringify({
    type: "about:blank",
    title: code,
    status,
    code,
    params: {},
    requestId: "req-e2e",
  }),
});
const ok = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

export async function mockAdminApi(page: Page, state: FakeState) {
  await page.route(`${API}/**`, async (route: Route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });

    const path = new URL(request.url()).pathname;
    const key = `${request.method()} ${path}`;
    const raw = request.postData();
    state.calls.push({ method: request.method(), path, body: raw ? JSON.parse(raw) : undefined });

    const answer = (() => {
      switch (key) {
        case "GET /admin/csrf":
          return ok({ csrfToken: "csrf-e2e" });
        case "GET /admin/me":
          if (state.signedInAs) return ok(state.signedInAs);
          return state.partial ? problem(401, "TOTP_REQUIRED") : problem(401, "UNAUTHENTICATED");
        case "POST /admin/auth/login":
          state.partial = true;
          return ok({ next: state.next, mustChangePassword: false, csrfToken: "csrf-partial" });
        case "POST /admin/auth/totp": {
          const code = (state.calls.at(-1)?.body as { code?: string } | undefined)?.code;
          if (code !== "123456") return problem(401, "TOTP_INVALID");
          state.signedInAs = state.member;
          state.partial = false;
          return ok({
            mustChangePassword: state.member.mustChangePassword,
            recoveryCodesLeft: 10,
            csrfToken: "csrf-ok",
          });
        }
        case "POST /admin/auth/enroll":
          return ok({
            secret: "JBSWY3DPEHPK3PXP",
            otpauthUri: "otpauth://totp/Amin:new%40example.org?secret=JBSWY3DPEHPK3PXP&issuer=Amin",
          });
        case "POST /admin/auth/enroll/confirm":
          state.signedInAs = state.member;
          state.partial = false;
          return ok({
            recoveryCodes: Array.from({ length: 10 }, (_, i) => `abcd${i}-fghj${i}`),
            mustChangePassword: state.member.mustChangePassword,
            csrfToken: "csrf-ok",
          });
        case "POST /admin/auth/logout":
          state.signedInAs = null;
          return { status: 204, body: "" };
        case "GET /admin/staff":
          return ok({ staff: state.staff });
        case "GET /admin/roles":
          return ok(ROLES);
        case "GET /admin/users":
          return ok({ items: [userListItem], nextCursor: null, searchedAs: null });
        case `GET /admin/users/${USER_ID}`: {
          // Sections follow the member's permissions, as the server decides them.
          const may = (p: string) => state.signedInAs?.permissions.includes(p) ?? false;
          return ok({
            ...userDetail,
            transactions: may("tx.read") ? userDetail.transactions : null,
            disputes: may("disputes.read") ? userDetail.disputes : null,
            activity: may("audit.read") ? [] : null,
          });
        }
        case `POST /admin/users/${USER_ID}/reveal`:
          return ok({ field: "phone", value: "09121234567" });
        case `GET /admin/users/${USER_ID}/transactions`:
          return ok(userDetail.transactions);
        case `GET /admin/transactions/${TX_REF}`:
          return ok(adminTransaction);
        case "GET /admin/disputes":
          return ok({ items: [disputeSummary], nextCursor: null });
        case "GET /admin/disputes/assignees":
          return ok({ assignees: [{ id: supportMember.id, fullName: supportMember.fullName }] });
        case `GET /admin/disputes/${DISPUTE_ID}`:
          return ok(disputeDetail);
        case "POST /admin/staff": {
          const body = state.calls.at(-1)?.body as {
            login: string;
            fullName: string;
            roleId: string;
          };
          const created: Staff = {
            id: "44444444-4444-4444-8444-444444444444",
            login: body.login,
            fullName: body.fullName,
            roleId: body.roleId,
            status: "active",
            mustChangePassword: true,
            totpEnrolled: false,
            createdAt: "2026-11-30T09:00:00.000Z",
          };
          state.staff.push(created);
          return ok(created, 201);
        }
        default:
          return problem(500, "INTERNAL");
      }
    })();
    await route.fulfill({ ...answer, headers: { ...CORS, "x-request-id": "req-e2e" } });
  });
}
