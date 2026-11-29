import type { FastifyRequest } from "fastify";
import { auditHash, GENESIS_HASH, redact } from "../../audit/audit.service";
import { idempotencyScope } from "../idempotency/idempotency.interceptor";
import { isRetryable, withTransaction, type TxPool } from "./db";

/** A pool that records statements and fails the callback on demand. */
function fakePool(log: string[]): TxPool {
  return {
    query: () => Promise.reject(new Error("unused")),
    connect: () =>
      Promise.resolve({
        query: ((text: string) => {
          log.push(text);
          return Promise.resolve({ rows: [], rowCount: 0 });
        }) as never,
        release: () => log.push("release"),
      }),
  };
}
const pgError = (code: string) => Object.assign(new Error(`pg ${code}`), { code });

describe("withTransaction", () => {
  it("retries a serialization failure and a deadlock, then succeeds", async () => {
    const log: string[] = [];
    let calls = 0;
    const result = await withTransaction(fakePool(log), () => {
      calls++;
      if (calls === 1) return Promise.reject(pgError("40001"));
      if (calls === 2) return Promise.reject(pgError("40P01"));
      return Promise.resolve("ok");
    });
    expect(result).toBe("ok");
    expect(calls).toBe(3);
    expect(log.filter((l) => l === "BEGIN")).toHaveLength(3);
    expect(log.filter((l) => l === "ROLLBACK")).toHaveLength(2);
    expect(log.filter((l) => l === "COMMIT")).toHaveLength(1);
    expect(log.filter((l) => l === "release")).toHaveLength(3);
  });

  it("gives up after the retry budget and rethrows the last error", async () => {
    let calls = 0;
    await expect(
      withTransaction(
        fakePool([]),
        () => {
          calls++;
          return Promise.reject(pgError("40001"));
        },
        { retries: 2 },
      ),
    ).rejects.toMatchObject({ code: "40001" });
    expect(calls).toBe(3);
  });

  it("does not retry other errors", async () => {
    let calls = 0;
    await expect(
      withTransaction(fakePool([]), () => {
        calls++;
        return Promise.reject(pgError("23505"));
      }),
    ).rejects.toMatchObject({ code: "23505" });
    expect(calls).toBe(1);
    expect(isRetryable(new Error("plain"))).toBe(false);
    expect(isRetryable(null)).toBe(false);
  });

  it("sets the isolation level right after BEGIN", async () => {
    const log: string[] = [];
    await withTransaction(fakePool(log), () => Promise.resolve(1), { isolation: "SERIALIZABLE" });
    expect(log.slice(0, 2)).toEqual(["BEGIN", "SET TRANSACTION ISOLATION LEVEL SERIALIZABLE"]);
  });
});

describe("idempotencyScope", () => {
  const req = (p: object) => p as FastifyRequest;
  it("is the owner for customers, the staff member for staff, and anon otherwise", () => {
    expect(idempotencyScope(req({ ownerId: "o1" }))).toBe("owner:o1");
    expect(idempotencyScope(req({ staffId: "s1" }))).toBe("staff:s1");
    expect(idempotencyScope(req({}))).toBe("anon");
  });
  it("keeps the namespaces apart even when the ids are equal", () => {
    expect(idempotencyScope(req({ ownerId: "1" }))).not.toBe(
      idempotencyScope(req({ staffId: "1" })),
    );
  });
});

describe("audit helpers", () => {
  it("redact masks listed keys at any depth, case-insensitively, and leaves the rest", () => {
    expect(redact({ Phone: "1", a: [{ iban: "x", ok: 1 }], b: { token: "t", n: null } })).toEqual({
      Phone: "[redacted]",
      a: [{ iban: "[redacted]", ok: 1 }],
      b: { token: "[redacted]", n: null },
    });
  });

  it("hashes the same content to the same value regardless of key order, and changes with any field", () => {
    const base = {
      at: new Date("2026-01-01T00:00:00.000Z"),
      actor_kind: "user",
      actor_id: "u",
      action: "a",
      target_kind: null,
      target_id: null,
      before: { x: 1, y: 2 },
      after: null,
      ip: null,
      user_agent: null,
      request_id: null,
    };
    const h = auditHash(GENESIS_HASH, base);
    expect(auditHash(GENESIS_HASH, { ...base, before: { y: 2, x: 1 } })).toBe(h);
    expect(auditHash(GENESIS_HASH, { ...base, action: "b" })).not.toBe(h);
    expect(auditHash("1".repeat(64), base)).not.toBe(h);
  });
});
