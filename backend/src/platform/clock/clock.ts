/**
 * Every business rule that depends on "now" (quote expiry, idempotency TTL, daily limits, schedules)
 * reads the time through this port, never `Date.now()`. Tests inject `FakeClock`.
 */
export abstract class Clock {
  abstract now(): Date;
}

export class SystemClock extends Clock {
  now(): Date {
    return new Date();
  }
}

export class FakeClock extends Clock {
  private current: Date;

  constructor(start: Date | string = "2026-01-01T00:00:00.000Z") {
    super();
    this.current = new Date(start);
  }

  now(): Date {
    return new Date(this.current);
  }

  set(to: Date | string): void {
    this.current = new Date(to);
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}
