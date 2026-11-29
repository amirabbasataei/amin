import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { accepted } from "./test-fixtures";
import { useOperation } from "./use-operation";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => vi.useRealTimers());

describe("useOperation: idempotency key", () => {
  it("starts with a UUID v4 key", () => {
    const { result } = renderHook(() => useOperation());
    expect(result.current.key).toMatch(UUID);
  });

  it("gives every operation its own key (no key shared between instances)", () => {
    const a = renderHook(() => useOperation());
    const b = renderHook(() => useOperation());
    expect(a.result.current.key).not.toBe(b.result.current.key);
  });

  it("sends the current key to submit", async () => {
    const { result } = renderHook(() => useOperation());
    const key = result.current.key;
    const submit = vi.fn(() => accepted());
    await act(() => result.current.run(submit));
    expect(submit).toHaveBeenCalledExactlyOnceWith(key);
  });

  it("replaces the key after a successful submit, so the next intent is new", async () => {
    const { result } = renderHook(() => useOperation());
    const first = result.current.key;
    await act(() => result.current.run(() => accepted()));
    expect(result.current.phase).toBe("done");
    expect(result.current.key).not.toBe(first);
  });

  it("keeps the key when the submit is refused, so a retry replays the same request", async () => {
    const { result } = renderHook(() => useOperation());
    const first = result.current.key;
    const seen: string[] = [];
    const refuse = (key: string) => {
      seen.push(key);
      return { ok: false, problem: { code: "FUNDS_FROZEN" } } as const;
    };
    await act(() => result.current.run(refuse));
    await act(() => result.current.run(refuse));
    expect(seen).toEqual([first, first]);
  });

  it("replaces the key when the user goes back to edit the form", async () => {
    const { result } = renderHook(() => useOperation());
    const first = result.current.key;
    act(() => result.current.toReview());
    act(() => result.current.back());
    expect(result.current.phase).toBe("form");
    expect(result.current.key).not.toBe(first);
  });

  it("replaces the key when the quote is refreshed", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useOperation({ quoteSeconds: 60 }));
    act(() => result.current.toReview());
    const first = result.current.key;
    act(() => result.current.quote.refresh());
    expect(result.current.key).not.toBe(first);
  });
});

describe("useOperation: steps", () => {
  it("moves form -> review -> done and records the transaction", async () => {
    const { result } = renderHook(() => useOperation());
    expect(result.current.phase).toBe("form");
    act(() => result.current.toReview());
    expect(result.current.phase).toBe("review");
    await act(() => result.current.run(() => accepted({ id: "abc" })));
    expect(result.current.phase).toBe("done");
    expect(result.current.tx?.id).toBe("abc");
  });

  it("stays on review with the problem when the submit is refused", async () => {
    const { result } = renderHook(() => useOperation());
    act(() => result.current.toReview());
    await act(() =>
      result.current.run(() => ({ ok: false, problem: { code: "BANK_UNVERIFIED" } })),
    );
    expect(result.current.phase).toBe("review");
    expect(result.current.failure).toEqual({ code: "BANK_UNVERIFIED" });
    expect(result.current.tx).toBeNull();
  });

  it("reports an unexpected throw as PRODUCT_UNAVAILABLE and keeps the key", async () => {
    const { result } = renderHook(() => useOperation());
    const key = result.current.key;
    act(() => result.current.toReview());
    await act(() =>
      result.current.run(() => {
        throw new Error("network down");
      }),
    );
    expect(result.current.failure).toEqual({ code: "PRODUCT_UNAVAILABLE" });
    expect(result.current.key).toBe(key);
    expect(result.current.submitting).toBe(false);
  });

  it("ignores a second submit while the first is in flight", async () => {
    const { result } = renderHook(() => useOperation());
    let finish: (v: ReturnType<typeof accepted>) => void = () => undefined;
    const slow = vi.fn(() => new Promise<ReturnType<typeof accepted>>((r) => (finish = r)));
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = result.current.run(slow);
      second = result.current.run(slow);
    });
    expect(result.current.submitting).toBe(true);
    await act(async () => {
      finish(accepted());
      await Promise.all([first, second]);
    });
    expect(slow).toHaveBeenCalledTimes(1);
    expect(result.current.phase).toBe("done");
  });

  it("reset returns to a clean form", async () => {
    const { result } = renderHook(() => useOperation());
    await act(() => result.current.run(() => accepted()));
    act(() => result.current.reset());
    expect(result.current.phase).toBe("form");
    expect(result.current.tx).toBeNull();
  });
});

describe("useOperation: quote expiry", () => {
  it("has no quote when no window is configured", () => {
    const { result } = renderHook(() => useOperation());
    act(() => result.current.toReview());
    expect(result.current.quote.secondsLeft).toBeUndefined();
    expect(result.current.quote.expired).toBe(false);
  });

  it("counts down on review and expires at zero", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useOperation({ quoteSeconds: 60 }));
    act(() => result.current.toReview());
    expect(result.current.quote.secondsLeft).toBe(60);
    act(() => void vi.advanceTimersByTime(10_000));
    expect(result.current.quote.secondsLeft).toBe(50);
    expect(result.current.quote.expired).toBe(false);
    act(() => void vi.advanceTimersByTime(50_000));
    expect(result.current.quote.secondsLeft).toBe(0);
    expect(result.current.quote.expired).toBe(true);
  });

  it("restarts the window on refresh", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useOperation({ quoteSeconds: 60 }));
    act(() => result.current.toReview());
    act(() => void vi.advanceTimersByTime(60_000));
    expect(result.current.quote.expired).toBe(true);
    act(() => result.current.quote.refresh());
    expect(result.current.quote.expired).toBe(false);
    expect(result.current.quote.secondsLeft).toBe(60);
  });
});
