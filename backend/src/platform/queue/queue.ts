/**
 * Background work (outbox relay, PSP inquiries, payouts, notifications) goes through this port so
 * domain code never imports BullMQ, and tests use `InMemoryQueue` instead of a Redis server.
 */
export interface JobOptions {
  /** Same id = same job: adding it twice enqueues once. Use it for outbox event ids. */
  jobId?: string;
  delayMs?: number;
  attempts?: number;
}

export interface QueuedJob {
  queue: string;
  name: string;
  data: unknown;
  options: JobOptions;
}

export abstract class JobQueue {
  abstract add(queue: string, name: string, data: unknown, options?: JobOptions): Promise<void>;
}

/** Test double: records jobs and can run them through a handler on demand. */
export class InMemoryQueue extends JobQueue {
  readonly jobs: QueuedJob[] = [];

  add(queue: string, name: string, data: unknown, options: JobOptions = {}): Promise<void> {
    // Mirror BullMQ: a repeated jobId is ignored.
    const duplicate =
      options.jobId !== undefined &&
      this.jobs.some((j) => j.queue === queue && j.options.jobId === options.jobId);
    if (!duplicate) this.jobs.push({ queue, name, data, options });
    return Promise.resolve();
  }

  /** Runs and removes every queued job for `queue` (jobs added meanwhile run too). */
  async drain(queue: string, handler: (job: QueuedJob) => Promise<void>): Promise<number> {
    let ran = 0;
    for (;;) {
      const index = this.jobs.findIndex((j) => j.queue === queue);
      const job = this.jobs[index];
      if (!job) return ran;
      this.jobs.splice(index, 1);
      await handler(job);
      ran++;
    }
  }
}
