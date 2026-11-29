import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform/platform.config";
import { OutboxService } from "./outbox.service";

/**
 * Polls the outbox and hands events to the job queue. It runs in the public app only (one relay per
 * process is plenty and `SKIP LOCKED` makes extra ones harmless) and never under Jest. A failure (Redis
 * down, say) is logged and retried on the next tick; the events stay in the table meanwhile.
 */
@Injectable()
export class OutboxRelay implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger(OutboxRelay.name);
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;

  constructor(
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig,
  ) {}

  onApplicationBootstrap(): void {
    const { env } = this.config;
    if (env.NODE_ENV === "test" || !env.OUTBOX_RELAY) return;
    this.schedule(env.OUTBOX_POLL_MS);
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
    let busy = false;
    try {
      // A full batch means there is probably more waiting: go again without the pause.
      busy = (await this.outbox.relayOnce()) > 0;
    } catch (err) {
      this.log.warn(`outbox relay failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!this.stopped) this.schedule(busy ? 0 : intervalMs);
  }
}
