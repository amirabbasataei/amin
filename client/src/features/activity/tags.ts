import { asset } from "@/lib/seed";
import type { Tx } from "@/lib/types";
import { TX_META } from "./tx-meta";

const KIND: Record<string, string> = {
  rial: "ریال",
  usd: "دلار",
  gold: "طلا",
  crypto: "رمزارز",
  fund: "صندوق",
  amian: "امیان",
  qatreh: "کریمان",
};
const STATUS: Partial<Record<Tx["status"], string>> = {
  pending: "در_انتظار",
  failed: "ناموفق",
  returned: "برگشتی",
};

/** Filter / search tags of a transaction: type, asset kinds, pockets, unusual status. */
export function tagsOf(t: Tx): string[] {
  const tags = new Set<string>([TX_META[t.type].label]);
  for (const id of [t.assetId, t.rel])
    if (id) {
      const k = KIND[asset(id).kind];
      if (k) tags.add(k);
    }
  for (const p of [t.pocketName, ...(t.pockets ?? [])])
    if (p && p !== "کیف اصلی") tags.add(p.replace(/\s/g, "_"));
  const status = STATUS[t.status];
  if (status) tags.add(status);
  return [...tags];
}
