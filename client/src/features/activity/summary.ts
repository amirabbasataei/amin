import type { Lookup } from "@/features/wallet/hooks";
import type { Transaction } from "@/lib/api/types";
import { formatAmount, PLACEHOLDER } from "@/lib/format";
import { sumMinor } from "@/lib/money";

/**
 * A transaction carries only the customer's own entries (positive = into the pocket). A row shows one asset:
 * the net of its entries, or, when they cancel out (a move between own pockets), the amount that moved.
 */
export interface Headline {
  assetId: string;
  /** Unsigned, minor units. */
  amountMinor: string;
  sign: 1 | -1 | 0;
}

/** `prefer` says which assets the screen is about; without a match, rial comes first. */
export function headline(t: Transaction, prefer?: (assetId: string) => boolean): Headline | null {
  const assets = [...new Set(t.entries.map((e) => e.assetId))];
  const nets = assets.map((assetId) => ({
    assetId,
    entries: t.entries.filter((e) => e.assetId === assetId),
  }));
  const net = (n: (typeof nets)[number]) => BigInt(sumMinor(n.entries.map((e) => e.amountMinor)));
  const wanted = prefer ? nets.filter((n) => prefer(n.assetId)) : [];
  const pool = wanted.length ? wanted : nets;
  const pick =
    pool.find((n) => n.assetId === "rial" && net(n) !== 0n) ??
    pool.find((n) => net(n) !== 0n) ??
    pool[0];
  if (!pick) return null;
  const total = net(pick);
  if (total !== 0n) {
    return {
      assetId: pick.assetId,
      amountMinor: (total < 0n ? -total : total).toString(10),
      sign: total < 0n ? -1 : 1,
    };
  }
  return {
    assetId: pick.assetId,
    amountMinor: sumMinor(
      pick.entries.filter((e) => BigInt(e.amountMinor) > 0n).map((e) => e.amountMinor),
    ),
    sign: 0,
  };
}

/** "+۵٬۰۰۰ ریال"; an asset the catalog does not list shows no number rather than a wrongly scaled one. */
export function amountText(
  assetId: string,
  amountMinor: string,
  sign: 1 | -1 | 0,
  lookup: Lookup,
): string {
  const a = lookup.asset(assetId);
  if (!a) return PLACEHOLDER;
  const mark = sign > 0 ? "+" : sign < 0 ? "−" : "";
  return `${mark}${formatAmount(amountMinor, a.decimals)} ${a.unit}`;
}

export const pocketNames = (t: Transaction, lookup: Lookup): string[] => [
  ...new Set(t.entries.map((e) => lookup.pocket(e.pocketId)?.name ?? "").filter(Boolean)),
];
