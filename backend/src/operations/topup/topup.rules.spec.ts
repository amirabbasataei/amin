import { isOpen, isSettled, nextCheckAt, TOPUP_STATUSES, watchIsOver } from "./topup.rules";

const created = new Date("2026-06-01T08:00:00.000Z");
const expires = new Date(created.getTime() + 30 * 60_000);
const at = (seconds: number) => new Date(created.getTime() + seconds * 1000);
const wait = (age: number, urgent: boolean) =>
  (nextCheckAt({ now: at(age), createdAt: created, expiresAt: expires, urgent }).getTime() -
    at(age).getTime()) /
  1000;

describe("top-up states", () => {
  it("knows which are still waiting and which automation leaves alone", () => {
    expect(TOPUP_STATUSES.filter(isOpen)).toEqual(["created", "pending"]);
    expect(TOPUP_STATUSES.filter(isSettled)).toEqual(["succeeded", "needs_review"]);
  });

  it("watches a payment for a day", () => {
    expect(watchIsOver(at(86_399), created)).toBe(false);
    expect(watchIsOver(at(86_400), created)).toBe(true);
  });
});

describe("when to ask the gateway again", () => {
  it.each([
    [60, 15],
    [600, 60],
    [3600, 600],
  ])("a payment that looks made, %is old: in %is", (age, delay) => {
    expect(wait(age, true)).toBe(delay);
  });

  it.each([
    [60, 60],
    [1200, 120],
    [3600, 1800],
  ])("a payment that looks unmade, %is old: in %is", (age, delay) => {
    expect(wait(age, false)).toBe(delay);
  });

  it("does not sleep past the moment it expires", () => {
    expect(wait(30 * 60 - 10, false)).toBe(10);
  });
});
