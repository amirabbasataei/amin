import type { Asset, Holding } from "@/lib/api/types";
import { sumMinor } from "@/lib/money";

export const ASSET_GROUPS = [
  { key: "rial", label: "نقد ریال", unit: "ریال", decimals: 0 },
  { key: "usd", label: "دلار", unit: "دلار", decimals: 2 },
  { key: "gold", label: "طلا", unit: "گرم", decimals: 3 },
  { key: "crypto", label: "رمزارز", unit: "ریال ارزش کل", decimals: 0 },
] as const;
export type AssetKey = (typeof ASSET_GROUPS)[number]["key"];

export interface Group {
  key: AssetKey;
  label: string;
  unit: string;
  decimals: number;
  /** What the card shows, in minor units; null while the server has no value for it. */
  amountMinor: string | null;
  /** Rial value from the server; null while some holding has no price. */
  valueMinor: string | null;
}

/** The server's values of some holdings added up for one card, or null if any of them is unpriced. */
export function valueOfHoldings(holdings: readonly Holding[]): string | null {
  const values = holdings.map((h) => h.valueMinor);
  return values.every((v) => v !== null) ? sumMinor(values) : null;
}

/**
 * دارایی‌ها همان موجودی کیف اصلی‌اند؛ پول داخل جیب‌ها جدا شمرده می‌شود.
 * Crypto is shown as the rial value of all coins; the others as their own amount.
 */
export function assetGroups(
  holdings: readonly Holding[],
  assets: readonly Asset[],
  mainPocketId: string | undefined,
): Group[] {
  const byId = new Map(assets.map((a) => [a.id, a]));
  return ASSET_GROUPS.map((g) => {
    const mine = holdings.filter(
      (h) => h.pocketId === mainPocketId && byId.get(h.assetId)?.kind === g.key,
    );
    const valueMinor = valueOfHoldings(mine);
    const crypto = g.key === "crypto";
    return {
      key: g.key,
      label: g.label,
      unit: g.unit,
      decimals: crypto ? 0 : (assets.find((a) => a.kind === g.key)?.decimals ?? g.decimals),
      amountMinor: crypto ? valueMinor : sumMinor(mine.map((h) => h.amountMinor)),
      valueMinor,
    };
  });
}
