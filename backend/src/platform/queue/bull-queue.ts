import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { Queue, Worker, type Processor } from "bullmq";
import IORedis from "ioredis";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform.config";
import { JobQueue, type JobOptions } from "./queue";

const DEFAULT_ATTEMPTS = 5;
const BACKOFF_MS = 1000;

/**
 * BullMQ implementation of `JobQueue`. Queues are created on first use, so merely building the app
 * never touches Redis. This needs a live Redis (see backend/CLAUDE.md for where it is tested).
 */
@Injectable()
export class BullJobQueue extends JobQueue implements OnApplicationShutdown {
  private readonly connections: IORedis[] = [];
  private readonly queues = new Map<string, Queue>();
  private readonly workers: Worker[] = [];

  constructor(@Inject(PLATFORM_CONFIG) private readonly config: PlatformConfig) {
    super();
  }

  private connection(): IORedis {
    // BullMQ requires maxRetriesPerRequest: null on its connections.
    const c = new IORedis(this.config.env.REDIS_URL, { maxRetriesPerRequest: null });
    this.connections.push(c);
    return c;
  }

  private queue(name: string): Queue {
    let q = this.queues.get(name);
    if (!q) {
      q = new Queue(name, { connection: this.connection() });
      this.queues.set(name, q);
    }
    return q;
  }

  async add(queue: string, name: string, data: unknown, options: JobOptions = {}): Promise<void> {
    await this.queue(queue).add(name, data, {
      jobId: options.jobId,
      delay: options.delayMs,
      attempts: options.attempts ?? DEFAULT_ATTEMPTS,
      backoff: { type: "exponential", delay: BACKOFF_MS },
      removeOnComplete: { age: 3600, count: 1000 },
      removeOnFail: { age: 7 * 24 * 3600 },
    });
  }

  /** Starts a worker for `queue`. Call it from a worker entry point, not from request handlers. */
  work(queue: string, processor: Processor, concurrency = 5): Worker {
    const worker = new Worker(queue, processor, { connection: this.connection(), concurrency });
    this.workers.push(worker);
    return worker;
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all(this.workers.map((w) => w.close()));
    await Promise.all([...this.queues.values()].map((q) => q.close()));
    for (const c of this.connections) c.disconnect();
  }
}
