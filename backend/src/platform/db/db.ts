import { Inject, Injectable } from "@nestjs/common";
import type { QueryResult, QueryResultRow } from "pg";
import { PG_POOL } from "../../database/database.module";

/** Anything that can run a query: a pool, a pinned client, or a transaction handle. */
export interface Queryable {
  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<R>>;
}

/** A connection checked out of a pool; give it back with `release()`. */
export interface Connection extends Queryable {
  release(): void;
}

/** The slice of `pg.Pool` the domain code needs (the test harness's transactional pool fits too). */
export interface TxPool extends Queryable {
  connect(): Promise<Connection>;
}

export type IsolationLevel = "READ COMMITTED" | "REPEATABLE READ" | "SERIALIZABLE";

export interface TransactionOptions {
  /** Defaults to the server's default (READ COMMITTED). */
  isolation?: IsolationLevel;
  /** Extra attempts after a serialization failure or deadlock. Default 3. */
  retries?: number;
}

const DEFAULT_RETRIES = 3;
/** 40001 serialization_failure, 40P01 deadlock_detected: both mean "nothing was applied, run it again". */
const RETRYABLE = new Set(["40001", "40P01"]);

export function isRetryable(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" && RETRYABLE.has(code);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Runs `fn` in one database transaction and commits when it returns, rolls back when it throws.
 * A serialization failure (40001) or deadlock (40P01) rolls back and runs `fn` again with a short
 * jittered backoff, so `fn` must be safe to repeat: do side effects (SMS, queue, provider calls)
 * through the outbox inside it, never directly. Other errors are rethrown untouched.
 */
export async function withTransaction<T>(
  pool: TxPool,
  fn: (tx: Queryable) => Promise<T>,
  options: TransactionOptions = {},
): Promise<T> {
  const retries = options.retries ?? DEFAULT_RETRIES;
  for (let attempt = 0; ; attempt++) {
    const conn = await pool.connect();
    try {
      await conn.query("BEGIN");
      if (options.isolation && options.isolation !== "READ COMMITTED") {
        // Must be the first statement of the transaction.
        await conn.query(`SET TRANSACTION ISOLATION LEVEL ${options.isolation}`);
      }
      const result = await fn(conn);
      await conn.query("COMMIT");
      return result;
    } catch (err) {
      await conn.query("ROLLBACK").catch(() => undefined);
      if (!isRetryable(err) || attempt >= retries) throw err;
    } finally {
      conn.release();
    }
    await sleep(10 * 2 ** attempt + Math.floor(Math.random() * 10));
  }
}

/** Injectable wrapper so services can be given a fake in tests. */
@Injectable()
export class Db {
  constructor(@Inject(PG_POOL) readonly pool: TxPool) {}

  withTransaction<T>(fn: (tx: Queryable) => Promise<T>, options?: TransactionOptions): Promise<T> {
    return withTransaction(this.pool, fn, options);
  }

  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<R>> {
    return this.pool.query<R>(text, values);
  }
}
