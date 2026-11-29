import { rial } from "@/lib/format";
import { asset } from "@/lib/seed";
import type { BalanceState, Holding } from "@/lib/types";
import { STATE_LABEL } from "./selectors";

export function StateBar({
  holdings,
  dark = false,
  height = 8,
}: {
  holdings: Holding[];
  dark?: boolean;
  height?: number;
}) {
  const by = new Map<BalanceState, number>();
  for (const h of holdings)
    by.set(h.state, (by.get(h.state) ?? 0) + h.amount * asset(h.assetId).priceRial);
  const sum = [...by.values()].reduce((a, b) => a + b, 0);
  if (!sum)
    return (
      <div style={{ height }} className={`rounded-full ${dark ? "bg-white/20" : "bg-line"}`} />
    );
  return (
    <div
      className={`flex gap-0.5 overflow-hidden rounded-full ${dark ? "bar-dark" : ""}`}
      style={{ height }}
      role="img"
      aria-label={[...by].map(([s, v]) => `${STATE_LABEL[s]}: ${rial(v)}`).join("، ")}
    >
      {[...by].map(([s, v]) => (
        <div
          key={s}
          className={`st st-${s}`}
          style={{ width: `${(v / sum) * 100}%`, minWidth: 5 }}
        />
      ))}
    </div>
  );
}

export function StateLegend({ holdings }: { holdings: Holding[] }) {
  const states = [...new Set(holdings.map((h) => h.state))];
  return (
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
      {states.map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <span className={`st st-${s} inline-block h-3 w-5 rounded-sm`} />
          {STATE_LABEL[s]}
        </li>
      ))}
    </ul>
  );
}
