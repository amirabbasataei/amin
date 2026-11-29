import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, type PoolClient, type QueryResult, type QueryResultRow } from "pg";

// process.loadEnvFile doesn't reach Jest's sandboxed process.env, so read .env directly.
function fromDotEnv(name: string): string | undefined {
  try {
    const line = readFileSync(join(__dirname, "..", ".env"), "utf8")
      .split(/\r?\n/)
      .find((l) => l.startsWith(`${name}=`));
    return line?.slice(name.length + 1).trim();
  } catch {
    return undefined; // no .env: rely on the real environment
  }
}

/** The database the integration and e2e tests may WIPE, or undefined when none is configured. */
export function testDatabaseUrl(): string | undefined {
  const url = process.env.DATABASE_URL_TEST ?? fromDotEnv("DATABASE_URL_TEST");
  if (url && !/_test$/.test(new URL(url).pathname.slice(1))) {
    throw new Error("DATABASE_URL_TEST must point at a *_test database");
  }
  return url;
}

/** Drops everything in the test database and re-applies every migration (forward-only, in order). */
export async function resetTestSchema(url: string): Promise<void> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    const dir = join(__dirname, "..", "migrations");
    for (const f of readdirSync(dir)
      .filter((x) => x.endsWith(".sql"))
      .sort()) {
      await client.query(readFileSync(join(dir, f), "utf8"));
    }
  } finally {
    await client.end();
  }
}

/** The slice of `pg.Pool` the app uses. */
export interface PoolLike {
  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<R>>;
  connect(): Promise<Pick<PoolClient, "query" | "release">>;
  end(): Promise<void>;
}

/**
 * A pool that runs everything on ONE connection inside an open transaction, rolled back after each
 * test, so e2e tests leave no rows behind and need no cleanup. Code that opens its own transaction
 * (`LedgerService.post`) gets savepoints instead, so its COMMIT/ROLLBACK stay local. The cost is that
 * deferred constraint triggers (the ledger balance check) only fire at the final rollback, so
 * ledger integration tests keep using a real pool (`ledger.service.int.spec.ts`).
 */
export class TransactionalDb implements PoolLike {
  private client: Client | undefined;
  private savepoints = 0;

  constructor(private readonly url: string) {}

  async begin(): Promise<void> {
    this.client = new Client({ connectionString: this.url });
    await this.client.connect();
    await this.client.query("BEGIN");
  }

  async rollback(): Promise<void> {
    const client = this.client;
    this.client = undefined;
    if (!client) return;
    await client.query("ROLLBACK").catch(() => undefined);
    await client.end();
  }

  private pinned(): Client {
    if (!this.client) throw new Error("TransactionalDb: call begin() in beforeEach");
    return this.client;
  }

  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<R>> {
    return this.pinned().query<R>(text, values);
  }

  connect(): Promise<Pick<PoolClient, "query" | "release">> {
    const client = this.pinned();
    const stack: string[] = [];
    const translate = (text: string): string => {
      const verb = text.trim().toUpperCase();
      if (verb === "BEGIN") {
        const name = `sp_${this.savepoints++}`;
        stack.push(name);
        return `SAVEPOINT ${name}`;
      }
      if (verb === "COMMIT") {
        return `RELEASE SAVEPOINT ${stack.pop() ?? "sp_missing"}`;
      }
      if (verb === "ROLLBACK") {
        const name = stack.pop() ?? "sp_missing";
        return `ROLLBACK TO SAVEPOINT ${name}`;
      }
      return text;
    };
    const facade = {
      query: (text: unknown, values?: unknown) =>
        typeof text === "string"
          ? client.query(translate(text), values as unknown[])
          : client.query(text as never),
      release: () => undefined,
    };
    return Promise.resolve(facade as unknown as Pick<PoolClient, "query" | "release">);
  }

  end(): Promise<void> {
    return Promise.resolve();
  }
}

/** For tests with no database: any query fails loudly. */
export class NoDb implements PoolLike {
  query(): Promise<never> {
    return Promise.reject(new Error("This test has no database (DATABASE_URL_TEST is not set)"));
  }
  connect(): Promise<never> {
    return this.query();
  }
  end(): Promise<void> {
    return Promise.resolve();
  }
}
