import { parseMinor } from "./money";
import {
  assertBalanced,
  assertWellFormed,
  requestHash,
  UnbalancedTransactionError,
  type PostInput,
} from "./ledger.rules";

const assets = new Map([
  ["a", "rial"],
  ["b", "rial"],
  ["c", "gold"],
]);

describe("parseMinor", () => {
  it("accepts integers beyond Number.MAX_SAFE_INTEGER without losing precision", () => {
    expect(parseMinor("1000000000000000000000001")).toBe(1000000000000000000000001n);
  });
  it.each(["1.5", "1e3", " 1", "", "01", "abc"])("rejects %j", (v) => {
    expect(() => parseMinor(v)).toThrow();
  });
});

describe("assertWellFormed", () => {
  it("rejects a single entry, zero amounts and duplicate accounts", () => {
    expect(() => assertWellFormed([{ accountId: "a", amount: 1n }])).toThrow(
      UnbalancedTransactionError,
    );
    expect(() =>
      assertWellFormed([
        { accountId: "a", amount: 0n },
        { accountId: "b", amount: 0n },
      ]),
    ).toThrow(UnbalancedTransactionError);
    expect(() =>
      assertWellFormed([
        { accountId: "a", amount: 1n },
        { accountId: "a", amount: -1n },
      ]),
    ).toThrow(UnbalancedTransactionError);
  });
});

describe("assertBalanced", () => {
  it("accepts entries that sum to zero per asset", () => {
    expect(() =>
      assertBalanced(
        [
          { accountId: "a", amount: -100n },
          { accountId: "b", amount: 100n },
        ],
        assets,
      ),
    ).not.toThrow();
  });

  it("rejects entries that sum to zero overall but not per asset", () => {
    expect(() =>
      assertBalanced(
        [
          { accountId: "a", amount: -100n },
          { accountId: "c", amount: 100n },
        ],
        assets,
      ),
    ).toThrow(UnbalancedTransactionError);
  });
});

describe("requestHash", () => {
  const base: PostInput = {
    idempotencyKey: "k",
    type: "move",
    entries: [
      { accountId: "a", amount: -5n },
      { accountId: "b", amount: 5n },
    ],
  };

  it("ignores entry order", () => {
    expect(requestHash(base)).toBe(requestHash({ ...base, entries: [...base.entries].reverse() }));
  });
  it("changes when an amount changes", () => {
    const other = {
      ...base,
      entries: [
        { accountId: "a", amount: -6n },
        { accountId: "b", amount: 6n },
      ],
    };
    expect(requestHash(other)).not.toBe(requestHash(base));
  });
});
