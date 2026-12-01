import type { Queryable } from "../platform/db/db";

/**
 * The pockets every customer has from the first sign-in (the demo's `system` pockets). They are keyed by
 * `code` so code can refer to them (`main` receives top-ups). Goal pockets are made by the customer.
 */
export const DEFAULT_POCKETS = [
  { code: "main", product: "kif", name: "کیف اصلی", color: "lapis", icon: "cash" },
  { code: "amian", product: "amian", name: "جمع‌سپاری امیان", color: "plum", icon: "trend" },
  { code: "qatreh", product: "qatreh", name: "کریمان", color: "kariman", icon: "kariman" },
  { code: "fgold", product: "kif", name: "صندوق طلا", color: "saffron", icon: "gold" },
  { code: "ffixed", product: "kif", name: "صندوق درآمد ثابت", color: "pistachio", icon: "bond" },
  { code: "finfl", product: "kif", name: "صندوق محافظت از تورم", color: "anar", icon: "shield" },
] as const;

/**
 * Creates the default pockets for an owner. Safe to call any number of times and from concurrent requests
 * (`ON CONFLICT DO NOTHING` on `(owner_id, code)`), so it runs on every sign-in and also back-fills
 * customers who signed up before the wallet existed. Call it inside the transaction that creates the owner.
 */
export async function ensureDefaultPockets(tx: Queryable, ownerId: string): Promise<void> {
  await tx.query(
    `INSERT INTO pockets (owner_id, kind, code, product, name, color, icon)
     SELECT $1, 'system', d.code, d.product, d.name, d.color, d.icon
       FROM unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::text[])
            AS d(code, product, name, color, icon)
     ON CONFLICT (owner_id, code) DO NOTHING`,
    [
      ownerId,
      DEFAULT_POCKETS.map((p) => p.code),
      DEFAULT_POCKETS.map((p) => p.product),
      DEFAULT_POCKETS.map((p) => p.name),
      DEFAULT_POCKETS.map((p) => p.color),
      DEFAULT_POCKETS.map((p) => p.icon),
    ],
  );
}
