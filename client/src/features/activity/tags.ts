import type { Lookup } from "@/features/wallet/hooks";
import type { Transaction } from "@/lib/api/types";
import { pocketNames } from "./summary";
import { txMeta } from "./tx-meta";

const KIND: Record<string, string> = {
  rial: "ریال",
  usd: "دلار",
  gold: "طلا",
  crypto: "رمزارز",
  fund: "صندوق",
  amian: "امیان",
  qatreh: "کریمان",
};

/** Filter / search tags of a transaction: type, asset kinds and pockets (the main pocket goes unsaid). */
export function tagsOf(t: Transaction, lookup: Lookup): string[] {
  const tags = new Set<string>([txMeta(t.type).label]);
  for (const e of t.entries) {
    const kind = KIND[lookup.asset(e.assetId)?.kind ?? ""];
    if (kind) tags.add(kind);
    const pocket = lookup.pocket(e.pocketId);
    if (pocket && pocket.code !== "main") tags.add(pocket.name);
  }
  return [...tags].map((x) => x.replace(/\s+/g, "_"));
}

/** Free-text search over what is loaded: every word must appear in the type, the reference, a pocket or a tag. */
export function matches(
  t: Transaction,
  lookup: Lookup,
  selected: string[],
  query: string,
): boolean {
  const tags = tagsOf(t, lookup);
  if (!selected.every((s) => tags.includes(s))) return false;
  const haystack = [txMeta(t.type).label, t.ref, ...pocketNames(t, lookup), ...tags]
    .join(" ")
    .toLowerCase();
  return query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.replace(/^#/, "").toLowerCase())
    .every((w) => haystack.includes(w));
}
