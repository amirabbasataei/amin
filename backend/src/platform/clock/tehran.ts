/**
 * Business days (daily limits, schedules, settlement cut-offs) are evaluated in Asia/Tehran
 * (DEVELOPMENT_PLAN.md D11). Iran abolished DST in 2022, but the offset is read from the
 * time-zone database rather than hard-coded, so a future rule change doesn't need a code change.
 */
export const BUSINESS_TIME_ZONE = "Asia/Tehran";

const formatter = new Intl.DateTimeFormat("en-US", {
  timeZone: BUSINESS_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function wallClock(instant: Date): WallClock {
  const parts: Record<string, number> = {};
  for (const p of formatter.formatToParts(instant)) {
    if (p.type !== "literal") parts[p.type] = Number(p.value);
  }
  return {
    year: parts.year ?? 0,
    month: parts.month ?? 0,
    day: parts.day ?? 0,
    hour: parts.hour ?? 0,
    minute: parts.minute ?? 0,
    second: parts.second ?? 0,
  };
}

/** Offset of Tehran from UTC at `instant`, in milliseconds (+3:30 now). */
export function tehranOffsetMs(instant: Date): number {
  const w = wallClock(instant);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  // Drop milliseconds from the instant: the formatter only has second resolution.
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The calendar day (`YYYY-MM-DD`, Gregorian) that `instant` falls on in Tehran. */
export function tehranDay(instant: Date): string {
  const w = wallClock(instant);
  const pad = (n: number, width = 2) => String(n).padStart(width, "0");
  return `${pad(w.year, 4)}-${pad(w.month)}-${pad(w.day)}`;
}

/** The UTC instant at which the Tehran day containing `instant` began. */
export function tehranDayStart(instant: Date): Date {
  const w = wallClock(instant);
  const localMidnightAsUtc = Date.UTC(w.year, w.month - 1, w.day);
  // Resolve the offset at the candidate instant, then once more in case the offset changed that day.
  let start = localMidnightAsUtc - tehranOffsetMs(new Date(localMidnightAsUtc));
  start = localMidnightAsUtc - tehranOffsetMs(new Date(start));
  return new Date(start);
}

/** The UTC instant at which the next Tehran day begins (exclusive end of the current day). */
export function tehranNextDayStart(instant: Date): Date {
  const w = wallClock(instant);
  const nextLocalMidnightAsUtc = Date.UTC(w.year, w.month - 1, w.day + 1);
  let start = nextLocalMidnightAsUtc - tehranOffsetMs(new Date(nextLocalMidnightAsUtc));
  start = nextLocalMidnightAsUtc - tehranOffsetMs(new Date(start));
  return new Date(start);
}
