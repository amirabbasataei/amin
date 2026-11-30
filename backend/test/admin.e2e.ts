import { totpCode } from "../src/staff/otp";
import type { LightMyRequestResponse } from "fastify";
import { PasswordService } from "../src/staff/password.service";
import type { Queryable } from "../src/platform/db/db";
import { ADMIN_ORIGIN, newKey, type TestApp } from "./app.e2e";

export const STRONG = "Correct-Horse-Battery-9";

export interface Problem {
  code: string;
  status: number;
  params: Record<string, unknown>;
}

/** Inserts a staff member (what `npm run staff:create-superadmin` or a super admin would). Returns the id. */
export async function insertStaff(
  db: Queryable,
  input: {
    login: string;
    roleId: string;
    password?: string;
    fullName?: string;
    mustChange?: boolean;
  },
): Promise<string> {
  const hash = await new PasswordService().hash(input.password ?? STRONG);
  const res = await db.query<{ id: string }>(
    `INSERT INTO staff_users (login, full_name, role_id, password_hash, must_change_password, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5, now(), now()) RETURNING id`,
    [input.login, input.fullName ?? "Test Person", input.roleId, hash, input.mustChange ?? false],
  );
  const id = res.rows[0]?.id;
  if (!id) throw new Error("staff insert failed");
  return id;
}

/**
 * A browser talking to the admin listener: keeps the cookies the server sets (the CSRF cookie, the
 * session cookie that is replaced when TOTP verification succeeds) and the CSRF token the server last
 * returned, and sends them the way a real front-end would.
 */
export class AdminBrowser {
  readonly jar = new Map<string, string>();
  csrfToken = "";
  /** The last TOTP secret this browser was shown at enrolment (the "authenticator app"). */
  secret: string | undefined;
  recoveryCodes: string[] = [];

  constructor(
    private readonly t: TestApp,
    private readonly ip?: string,
  ) {}

  get sessionCookieName(): string {
    return "amin_admin_sid";
  }

  get sid(): string | undefined {
    return this.jar.get(this.sessionCookieName);
  }

  private cookieHeader(): string {
    return [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  private absorb(res: LightMyRequestResponse): void {
    for (const c of res.cookies) {
      if (c.value === "") this.jar.delete(c.name);
      else this.jar.set(c.name, c.value);
    }
    if (
      res.headers["content-type"]?.toString().includes("json") &&
      res.body.includes("csrfToken")
    ) {
      const token = (res.json() as { csrfToken?: string }).csrfToken;
      if (token) this.csrfToken = token;
    }
  }

  /** Fetches the anonymous CSRF cookie and token, like a front-end does on load. */
  async start(): Promise<this> {
    const res = await this.send("GET", "/admin/csrf");
    this.csrfToken = (res.json() as { csrfToken: string }).csrfToken;
    return this;
  }

  async send(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    url: string,
    payload?: unknown,
    options: { idempotencyKey?: string | false; headers?: Record<string, string> } = {},
  ): Promise<LightMyRequestResponse> {
    const headers: Record<string, string> = { ...options.headers };
    const cookie = this.cookieHeader();
    if (cookie) headers.cookie = cookie;
    if (method !== "GET") {
      headers.origin = ADMIN_ORIGIN;
      headers["x-csrf-token"] = this.csrfToken;
      if (options.idempotencyKey !== false)
        headers["idempotency-key"] = options.idempotencyKey ?? newKey();
    }
    const res = await this.t.inject({
      method,
      url,
      headers,
      ...(payload === undefined ? {} : { payload: payload as object }),
      ...(this.ip ? { remoteAddress: this.ip } : {}),
    });
    this.absorb(res);
    return res;
  }

  get = (url: string) => this.send("GET", url);
  post = (url: string, payload?: unknown, options?: Parameters<AdminBrowser["send"]>[3]) =>
    this.send("POST", url, payload, options);

  // ---------------------------------------------------------------- the sign-in flow

  login(login: string, password = STRONG) {
    return this.post("/admin/auth/login", { login, password }, { idempotencyKey: false });
  }

  /** The 6-digit code the authenticator app shows now (the fake clock decides what "now" is). */
  async code(secret = this.secret): Promise<string> {
    if (!secret) throw new Error("no authenticator secret");
    return totpCode(secret, Math.floor(this.t.clock.now().getTime() / 1000));
  }

  /** Password, enrolment and the first code: a verified session. Remembers the secret and recovery codes. */
  async enrollAndSignIn(login: string, password = STRONG): Promise<this> {
    const loggedIn = await this.login(login, password);
    if (loggedIn.statusCode !== 200) throw new Error(`login: ${loggedIn.body}`);
    const enroll = await this.post("/admin/auth/enroll", undefined, { idempotencyKey: false });
    if (enroll.statusCode !== 200) throw new Error(`enroll: ${enroll.body}`);
    this.secret = (enroll.json() as { secret: string }).secret;
    const confirm = await this.post(
      "/admin/auth/enroll/confirm",
      { code: await this.code() },
      { idempotencyKey: false },
    );
    if (confirm.statusCode !== 200) throw new Error(`enroll/confirm: ${confirm.body}`);
    this.recoveryCodes = (confirm.json() as { recoveryCodes: string[] }).recoveryCodes;
    return this;
  }

  /** Password then the current authenticator code, for a member who already enrolled. */
  async signIn(login: string, password = STRONG, code?: string): Promise<LightMyRequestResponse> {
    const loggedIn = await this.login(login, password);
    if (loggedIn.statusCode !== 200) return loggedIn;
    return this.post(
      "/admin/auth/totp",
      { code: code ?? (await this.code()) },
      { idempotencyKey: false },
    );
  }

  /** Confirms the second factor for a sensitive action (moves the clock to the next step first). */
  async reauth(code?: string): Promise<LightMyRequestResponse> {
    return this.post(
      "/admin/auth/reauth",
      { code: code ?? (await this.code()) },
      { idempotencyKey: false },
    );
  }
}

/** A fresh, started browser. */
export async function browser(t: TestApp, ip?: string): Promise<AdminBrowser> {
  return new AdminBrowser(t, ip).start();
}

export const STEP_MS = 30_000;
