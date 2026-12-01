import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform/platform.config";
import { KycService } from "./kyc.service";

/**
 * Re-checks pending provider cases on a timer, as a backstop for a webhook that never arrives. Public
 * app only, never under Jest; `KYC_POLL_MS=0` turns it off. Several processes may run it: a decision is
 * applied once (the case row is locked), so a duplicate tick is harmless.
 */
@Injectable()
export class KycPoller implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger(KycPoller.name);
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;

  constructor(
    @Inject(KycService) private readonly kyc: KycService,
    @Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig,
  ) {}

  onApplicationBootstrap(): void {
    const { env } = this.config;
    if (env.NODE_ENV === "test" || env.KYC_POLL_MS === 0) return;
    this.schedule(env.KYC_POLL_MS);
  }

  onApplicationShutdown(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private schedule(intervalMs: number): void {
    this.timer = setTimeout(() => {
      void this.tick(intervalMs);
    }, intervalMs);
    this.timer.unref();
  }

  private async tick(intervalMs: number): Promise<void> {
    try {
      await this.kyc.pollPending();
    } catch (err) {
      this.log.warn(`kyc poll failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!this.stopped) this.schedule(intervalMs);
  }
}
