import { Writable } from "node:stream";
import { HttpException, NotFoundException } from "@nestjs/common";
import pino from "pino";
import { InsufficientFundsError, UnknownAccountError } from "../ledger/ledger.rules";
import { isProblemCode, PROBLEM_CODES } from "./errors/codes";
import { DomainError } from "./errors/domain-error";
import { problemType, toProblem } from "./errors/problem.filter";
import { buildLoggerOptions, pathOnly } from "./http/logging";
import { generateRequestId } from "./http/request-id";
import { canonicalJson, httpRequestHash } from "./idempotency/idempotency.service";
import { InMemoryQueue } from "./queue/queue";

describe("problem catalog", () => {
  it("contains every code the plan names in section 5", () => {
    const required = [
      "ACCOUNT_READ_ONLY",
      "PRODUCT_UNAVAILABLE",
      "FUNDS_FROZEN",
      "POCKET_LOCKED",
      "KYC_REQUIRED",
      "BANK_UNVERIFIED",
      "DAILY_LIMIT",
      "ASSET_RULE",
      "INSUFFICIENT_FUNDS",
      "QUOTE_EXPIRED",
      "QUOTE_MISMATCH",
      "STEP_UP_REQUIRED",
      "IDEMPOTENCY_KEY_REUSED",
      "RATE_LIMITED",
      "OTP_INVALID",
      "OTP_LOCKED",
      "APPROVAL_SELF_FORBIDDEN",
    ];
    for (const code of required) expect(isProblemCode(code)).toBe(true);
    expect(isProblemCode("NOPE")).toBe(false);
    expect(isProblemCode("toString")).toBe(false);
  });

  it("uses valid HTTP error statuses", () => {
    for (const { status } of Object.values(PROBLEM_CODES)) {
      expect(status).toBeGreaterThanOrEqual(400);
      expect(status).toBeLessThan(600);
    }
  });
});

describe("toProblem", () => {
  it("maps the existing ledger errors by their catalog entry", () => {
    expect(toProblem(new InsufficientFundsError(), "r1")).toMatchObject({
      code: "INSUFFICIENT_FUNDS",
      status: 409,
      requestId: "r1",
    });
    expect(toProblem(new UnknownAccountError(), "r1")).toMatchObject({
      code: "UNKNOWN_ACCOUNT",
      status: 500,
    });
  });

  it("keeps domain params and builds a stable type URN", () => {
    const p = toProblem(new DomainError("POCKET_LOCKED", undefined, { until: "x" }), "r");
    expect(p.params).toEqual({ until: "x" });
    expect(p.type).toBe("urn:amin:problem:pocket-locked");
    expect(problemType("OTP_INVALID")).toBe("urn:amin:problem:otp-invalid");
  });

  it("translates framework errors by status and hides everything else", () => {
    expect(toProblem(new NotFoundException("Cannot GET /x"), "r")).toMatchObject({
      code: "NOT_FOUND",
      title: "Not found",
    });
    expect(toProblem(new HttpException("teapot", 418), "r")).toMatchObject({
      code: "BAD_REQUEST",
      status: 418,
    });
    expect(toProblem({ statusCode: 413 }, "r")).toMatchObject({ status: 413 });
    const hidden = toProblem(new Error("db password is hunter2"), "r");
    expect(hidden).toMatchObject({ code: "INTERNAL", status: 500 });
    expect(JSON.stringify(hidden)).not.toContain("hunter2");
    expect(toProblem("a string", "r").code).toBe("INTERNAL");
  });
});

describe("request id", () => {
  const req = (id?: string) => ({ headers: id === undefined ? {} : { "x-request-id": id } });
  it("accepts a short safe id and mints a UUID otherwise", () => {
    expect(generateRequestId(req("abc-123") as never)).toBe("abc-123");
    expect(generateRequestId(req("a".repeat(65)) as never)).toMatch(/^[0-9a-f-]{36}$/);
    expect(generateRequestId(req("bad id\r\nx: y") as never)).toMatch(/^[0-9a-f-]{36}$/);
    expect(generateRequestId(req() as never)).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("log redaction", () => {
  function capture(write: (log: pino.Logger) => void): string {
    let out = "";
    const stream = new Writable({
      write(chunk: Buffer, _enc, cb) {
        out += chunk.toString();
        cb();
      },
    });
    const log = pino(buildLoggerOptions("info"), stream);
    write(log);
    return out;
  }

  it("redacts credentials and PII at several depths", () => {
    const out = capture((log) =>
      log.info(
        {
          phone: "+989121234567",
          body: { nationalId: "0012345678", iban: "IR120170000000123456789012" },
          user: { profile: { fullName: "علی رضایی" } },
          req: { headers: { authorization: "Bearer abc", cookie: "sid=1" } },
          res: { headers: { "set-cookie": "sid=2" } },
          keep: "visible",
        },
        "hello",
      ),
    );
    for (const secret of ["989121234567", "0012345678", "IR12017", "رضایی", "Bearer", "sid="]) {
      expect(out).not.toContain(secret);
    }
    expect(out).toContain("visible");
    expect(out).toContain("[redacted]");
  });

  it("logs the request path without its query string", () => {
    const out = capture((log) =>
      log.info({ req: { method: "GET", url: "/otp?phone=zzqx&x=1", id: "r1" } }, "request"),
    );
    expect(out).toContain('"url":"/otp"');
    // Letters, because the line also carries a timestamp that can contain any short run of digits.
    expect(out).not.toContain("zzqx");
    expect(pathOnly("/a?b=c")).toBe("/a");
  });
});

describe("idempotency hashing", () => {
  it("canonicalises key order and treats missing bodies as null", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: [{ y: 1, x: 2 }] } })).toBe(
      '{"a":{"c":[{"x":2,"y":1}],"d":2},"b":1}',
    );
    expect(canonicalJson(undefined)).toBe("null");
  });

  it("changes with method, url or body", () => {
    const base = httpRequestHash("POST", "/a", { x: 1 });
    expect(httpRequestHash("post", "/a", { x: 1 })).toBe(base);
    expect(httpRequestHash("POST", "/a", { x: 2 })).not.toBe(base);
    expect(httpRequestHash("POST", "/b", { x: 1 })).not.toBe(base);
    expect(httpRequestHash("PUT", "/a", { x: 1 })).not.toBe(base);
  });
});

describe("InMemoryQueue", () => {
  it("records jobs, ignores a repeated jobId and drains in order", async () => {
    const q = new InMemoryQueue();
    await q.add("outbox", "publish", { n: 1 }, { jobId: "e1" });
    await q.add("outbox", "publish", { n: 1 }, { jobId: "e1" });
    await q.add("outbox", "publish", { n: 2 }, { jobId: "e2" });
    await q.add("other", "x", {});
    expect(q.jobs).toHaveLength(3);

    const seen: unknown[] = [];
    const ran = await q.drain("outbox", async (job) => {
      seen.push(job.data);
    });
    expect(ran).toBe(2);
    expect(seen).toEqual([{ n: 1 }, { n: 2 }]);
    expect(q.jobs.map((j) => j.queue)).toEqual(["other"]);
  });
});
