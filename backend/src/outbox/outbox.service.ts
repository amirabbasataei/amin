import { Inject, Injectable } from "@nestjs/common";
import { PG_POOL } from "../database/database.module";
import { Clock } from "../platform/clock/clock";
import { withTransaction, type Queryable, type TxPool } from "../platform/db/db";
import { JobQueue } from "../platform/queue/queue";

/** The queue every outbox event is published to; workers dispatch on the job name (= the topic). */
export const OUTBOX_QUEUE = "outbox";
const DEFAULT_BATCH = 100;

/**
 * Side effects (SMS, push, provider calls) never run inside the money transaction. They are written
 * as outbox rows in that transaction (`enqueue`) and published to the job queue after it commits (`relayOnce`).
 */
@Injectable()
export class OutboxService {
  constructor(
    @Inject(PG_POOL) private readonly pool: TxPool,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(JobQueue) private readonly queue: JobQueue,
  ) {}

  /** Writes an event in the caller's transaction: it exists only if the transaction commits. */
  async enqueue(tx: Queryable, topic: string, payload: unknown): Promise<string> {
    const res = await tx.query<{ id: string }>(
      "INSERT INTO outbox (topic, payload, created_at) VALUES ($1, $2, $3) RETURNING id",
      [topic, JSON.stringify(payload ?? null), this.clock.now()],
    );
    const id = res.rows[0]?.id;
    if (!id) throw new Error("Outbox insert returned no id");
    return id;
  }

  /**
   * Publishes up to `batch` unpublished events, oldest first, and returns how many. Rows are claimed with
   * `FOR UPDATE SKIP LOCKED`, so several relays never publish the same row at once, and each job id is the
   * outbox id, so a crash between queueing and committing re-queues the same job (the queue ignores
   * the duplicate). The result is that each event is published exactly once; the worker that handles
   * it still has to tolerate a retry of its own job.
   */
  async relayOnce(batch = DEFAULT_BATCH): Promise<number> {
    return withTransaction(this.pool, async (tx) => {
      const rows = await tx.query<{ id: string; topic: string; payload: unknown }>(
        `SELECT id, topic, payload FROM outbox
         WHERE published_at IS NULL ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED`,
        [batch],
      );
      for (const row of rows.rows) {
        await this.queue.add(OUTBOX_QUEUE, row.topic, row.payload, { jobId: `outbox-${row.id}` });
      }
      if (rows.rows.length > 0) {
        await tx.query("UPDATE outbox SET published_at = $2 WHERE id = ANY($1::bigint[])", [
          rows.rows.map((r) => r.id),
          this.clock.now(),
        ]);
      }
      return rows.rows.length;
    });
  }
}
