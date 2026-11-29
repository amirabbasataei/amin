import { FakeClock, SystemClock } from "./clock";
import { tehranDay, tehranDayStart, tehranNextDayStart, tehranOffsetMs } from "./tehran";

describe("Clock", () => {
  it("FakeClock returns the set time and advances on demand", () => {
    const clock = new FakeClock("2026-03-01T10:00:00Z");
    expect(clock.now().toISOString()).toBe("2026-03-01T10:00:00.000Z");
    clock.advance(60_000);
    expect(clock.now().toISOString()).toBe("2026-03-01T10:01:00.000Z");
    clock.set("2027-01-01T00:00:00Z");
    expect(clock.now().toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it("FakeClock hands out copies so callers cannot mutate it", () => {
    const clock = new FakeClock("2026-03-01T10:00:00Z");
    clock.now().setFullYear(1999);
    expect(clock.now().getUTCFullYear()).toBe(2026);
  });

  it("SystemClock is close to real time", () => {
    expect(Math.abs(new SystemClock().now().getTime() - Date.now())).toBeLessThan(1000);
  });
});

describe("Tehran day helpers", () => {
  it("uses +03:30 (no DST)", () => {
    expect(tehranOffsetMs(new Date("2026-01-15T12:00:00Z"))).toBe(3.5 * 3_600_000);
    expect(tehranOffsetMs(new Date("2026-07-15T12:00:00Z"))).toBe(3.5 * 3_600_000);
  });

  it("starts the day at 20:30Z of the previous UTC day", () => {
    expect(tehranDayStart(new Date("2026-05-10T12:00:00Z")).toISOString()).toBe(
      "2026-05-09T20:30:00.000Z",
    );
  });

  it("puts 20:29:59Z and 20:30:00Z on different Tehran days", () => {
    const before = new Date("2026-05-09T20:29:59Z");
    const after = new Date("2026-05-09T20:30:00Z");
    expect(tehranDay(before)).toBe("2026-05-09");
    expect(tehranDay(after)).toBe("2026-05-10");
    expect(tehranDayStart(before).toISOString()).toBe("2026-05-08T20:30:00.000Z");
    expect(tehranDayStart(after).toISOString()).toBe("2026-05-09T20:30:00.000Z");
  });

  it("returns the next day start as the exclusive end of the day", () => {
    const t = new Date("2026-05-10T12:00:00Z");
    expect(tehranNextDayStart(t).toISOString()).toBe("2026-05-10T20:30:00.000Z");
    expect(tehranNextDayStart(t).getTime() - tehranDayStart(t).getTime()).toBe(86_400_000);
  });

  it("ignores milliseconds when finding the day start", () => {
    expect(tehranDayStart(new Date("2026-05-10T12:00:00.999Z")).toISOString()).toBe(
      "2026-05-09T20:30:00.000Z",
    );
  });
});
