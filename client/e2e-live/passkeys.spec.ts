import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { build } from "esbuild";
import type { KifName, Outcome } from "./harness";

/**
 * Passkeys end to end (Phase 9): the real `features/auth/passkey.ts`, the real `@simplewebauthn/browser`,
 * Chromium's virtual authenticator (DevTools `WebAuthn` domain) and a RUNNING API. The page is served at the
 * customer app's origin by a tiny server on port 3100, so no Next server is needed and the relying party matches
 * `CLIENT_ORIGIN` (http://localhost:3100, rpId `localhost`).
 *
 * The API prints one-time codes to a log in development; `LIVE_SMS_LOG` names that file.
 */
const API = process.env.LIVE_API_URL ?? "http://localhost:4000";
const ORIGIN = "http://localhost:3100";
const SMS_LOG = process.env.LIVE_SMS_LOG;

const phone = `0912${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
const e164 = `+98${phone.slice(1)}`;

let page: Page;
let server: Server;
let cdp: CDPSession;
let authenticatorId: string;

/** The latest code sent to the test number (waits for the line to appear). */
async function lastCode(): Promise<string> {
  for (let i = 0; i < 50; i++) {
    const log = SMS_LOG ? readFileSync(SMS_LOG, "utf8") : "";
    const hits = [...log.matchAll(new RegExp(`one-time code for \\${e164}: (\\d{6})`, "g"))];
    const last = hits.at(-1)?.[1];
    if (last) return last;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`no one-time code for ${e164} in ${SMS_LOG ?? "(LIVE_SMS_LOG is not set)"}`);
}

const call = (name: KifName, ...args: unknown[]): Promise<Outcome> =>
  page.evaluate(
    ([n, a]) =>
      (
        window as unknown as { kif: { run: (n: string, a: unknown[]) => Promise<unknown> } }
      ).kif.run(n as string, a as unknown[]) as Promise<Outcome>,
    [name, args] as const,
  );

async function ok(name: KifName, ...args: unknown[]): Promise<unknown> {
  const r = await call(name, ...args);
  expect(r, `${name} should succeed: ${JSON.stringify(r)}`).toMatchObject({ ok: true });
  return (r as Extract<Outcome, { ok: true }>).value;
}

async function fails(name: KifName, ...args: unknown[]) {
  const r = await call(name, ...args);
  expect(r.ok, `${name} should fail`).toBe(false);
  return (r as Extract<Outcome, { ok: false }>).error;
}

const credentials = async () =>
  (await cdp.send("WebAuthn.getCredentials", { authenticatorId })).credentials;

test.describe.serial("passkeys against the live API", () => {
  test.skip(!SMS_LOG, "LIVE_SMS_LOG is not set (see playwright.live.config.ts)");

  test.beforeAll(async ({ browser }) => {
    const bundle = await build({
      entryPoints: [join(__dirname, "harness.ts")],
      bundle: true,
      format: "iife",
      platform: "browser",
      target: "es2022",
      write: false,
      define: { __API__: JSON.stringify(API) },
    });
    const script = bundle.outputFiles[0]?.text ?? "";

    const context = await browser.newContext();
    page = await context.newPage();
    if (process.env.LIVE_DEBUG) {
      page.on("requestfailed", (r) =>
        console.log("requestfailed", r.method(), r.url(), r.failure()?.errorText),
      );
      page.on("console", (m) => console.log("console", m.type(), m.text()));
    }
    // A real server on the customer app's port, not `page.route`: Chrome's local-network-access check treats
    // a synthetic response as a public page and refuses its calls to the API on loopback.
    server = createServer((req, res) => {
      const js = req.url === "/harness.js";
      res.writeHead(200, { "content-type": js ? "text/javascript" : "text/html; charset=utf-8" });
      res.end(
        js
          ? script
          : '<!doctype html><meta charset="utf-8"><title>passkey harness</title><script src="/harness.js"></script>',
      );
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(3100, "127.0.0.1", resolve);
    });
    await page.goto(`${ORIGIN}/`);

    cdp = await context.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    ({ authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        ctap2Version: "ctap2_1",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    }));
  });

  test.afterAll(async () => {
    await page.context().close();
    await new Promise((resolve) => server.close(resolve));
  });

  test("signs in with a one-time code, then a passkey needs a step-up to be added", async () => {
    await ok("csrf");
    await ok("requestOtp", phone);
    await ok("verifyOtp", phone, await lastCode());
    expect(await ok("me")).toMatchObject({ phone: e164 });
    expect(await ok("listPasskeys")).toEqual({ passkeys: [] });

    // Adding is refused until a fresh check: the options call answers STEP_UP_REQUIRED.
    const refused = await fails("registerPasskey", "Virtual device");
    expect(refused).toMatchObject({ status: 401, code: "STEP_UP_REQUIRED" });
    expect(refused.params).toEqual({ purpose: "passkey", methods: ["otp"] });
    expect(await credentials()).toHaveLength(0);
  });

  test("a code for the step-up opens the window; the browser registers a passkey the server verified", async () => {
    // The sign-in code started the 60 s resend cooldown for this number.
    await page.waitForTimeout(61_000);
    await ok("requestStepUpOtp", "passkey");
    await ok("verifyStepUpOtp", "passkey", await lastCode());

    await ok("registerPasskey", "Virtual device");

    const listed = (await ok("listPasskeys")) as { passkeys: Array<{ id: string; name: string }> };
    expect(listed.passkeys).toHaveLength(1);
    expect(listed.passkeys[0]?.name).toBe("Virtual device");
    const [stored] = await credentials();
    expect(stored?.isResidentCredential).toBe(true);
  });

  test("signs in with the passkey alone: no code, a new session, and the counter moves", async () => {
    await ok("logout");
    expect(await fails("me")).toMatchObject({ status: 401, code: "UNAUTHENTICATED" });

    await ok("signInWithPasskey");
    expect(await ok("me")).toMatchObject({ phone: e164 });
    const [after] = await credentials();
    expect(after?.signCount).toBeGreaterThan(0);
  });

  test("removing a passkey needs a step-up in the new session; a passkey check satisfies it", async () => {
    const { passkeys } = (await ok("listPasskeys")) as { passkeys: Array<{ id: string }> };
    const id = passkeys[0]?.id ?? "";
    const refused = await fails("deletePasskey", id);
    expect(refused).toMatchObject({ status: 401, code: "STEP_UP_REQUIRED" });
    expect(refused.params).toEqual({ purpose: "passkey", methods: ["passkey", "otp"] });

    await ok("stepUpWithPasskey", "passkey");
    await ok("deletePasskey", id);
    expect(await ok("listPasskeys")).toEqual({ passkeys: [] });

    // The device still holds its half, but the server no longer knows the passkey.
    await ok("logout");
    expect(await fails("signInWithPasskey")).toMatchObject({ code: "PASSKEY_INVALID" });
    expect(await fails("me")).toMatchObject({ status: 401 });
  });
});
