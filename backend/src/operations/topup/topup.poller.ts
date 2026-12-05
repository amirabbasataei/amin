import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { Clock } from "../../platform/clock/clock";
import { PLATFORM_CONFIG, type PlatformConfig } from "../../platform/platform.config";
import { TOPUP } from "./topup.config";
import { TopupService } from "./topup.service";

/**
 * Resolves pending top-ups on a timer: a gateway gives an unverified payment back after a while, so this must
 * keep running wherever the API runs. Public app only, never under Jest; `TOPUP_POLL_MS=0` turns it off.
 * Several processes may run it: a row is claimed by one, and a credit is applied once whoever asks.
 */
@Injectable()
export class TopupPoller implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger(TopupPoller.name);
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;
  private sweptAt = 0;

  constructor(
    @Inject(TopupService) private readonly topups: TopupService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig,
  ) {}

  onApplicationBootstrap(): void {
    const { env } = this.config;
    if (env.NODE_ENV === "test" || env.TOPUP_POLL_MS === 0) return;
    this.schedule(env.TOPUP_POLL_MS);
  }

  onApplicationShutdown(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  /** One turn: the due checks, and once a minute the gateway's list of unverified payments. */
  async runOnce(): Promise<void> {
    await this.topups.pollDue();
    const now = this.clock.now().getTime();
    if (now - this.sweptAt < TOPUP.sweepEveryMs) return;
    this.sweptAt = now;
    await this.topups.sweepUnverified();
  }

  private schedule(intervalMs: number): void {
    this.timer = setTimeout(() => {
      void this.tick(intervalMs);
    }, intervalMs);
    this.timer.unref();
  }

  private async tick(intervalMs: number): Promise<void> {
    try {
      await this.runOnce();
    } catch (err) {
      this.log.warn(`top-up poll failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!this.stopped) this.schedule(intervalMs);
  }
}
