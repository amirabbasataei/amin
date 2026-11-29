import type { Queryable } from "../src/platform/db/db";

let counter = 0;

/** Inserts minimal catalog rows for the given asset ids (ignores ones that already exist). */
export async function ensureAssets(db: Queryable, ids: string[]): Promise<void> {
  for (const id of ids) {
    await db.query(
      `INSERT INTO assets (id, kind, product, name, short_name, unit, decimals, status)
       VALUES ($1, 'crypto', 'kif', $1, $1, $1, 2, 'live') ON CONFLICT DO NOTHING`,
      [id],
    );
  }
}

/** A customer: a `users` row and its owner. Returns the owner id. */
export async function newUserOwner(db: Queryable): Promise<string> {
  const phone = `+98900${String(1_000_000 + counter++)}${Math.floor(Math.random() * 1000)}`;
  const user = await db.query<{ id: string }>(
    "INSERT INTO users (phone_e164) VALUES ($1) RETURNING id",
    [phone],
  );
  const owner = await db.query<{ id: string }>(
    "INSERT INTO owners (kind, ref_id) VALUES ('user', $1) RETURNING id",
    [user.rows[0]?.id],
  );
  const id = owner.rows[0]?.id;
  if (!id) throw new Error("owner insert failed");
  return id;
}

export async function newPocket(db: Queryable, ownerId: string, code?: string): Promise<string> {
  const res = await db.query<{ id: string }>(
    `INSERT INTO pockets (owner_id, kind, code, product, name)
     VALUES ($1, 'goal', $2, 'kif', 'test pocket') RETURNING id`,
    [ownerId, code ?? null],
  );
  const id = res.rows[0]?.id;
  if (!id) throw new Error("pocket insert failed");
  return id;
}
