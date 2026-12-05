import { txMeta } from "@/features/activity/tx-meta";
import { dateTime, fa } from "@/lib/format";
import { asset } from "@/lib/seed";
import type { Tx } from "@/lib/types";

/** A line of the sample history on a screen that is not on the API yet. @deprecated temp */
export function DemoTxRow({ t }: { t: Tx }) {
  const { icon: I, color } = txMeta(t.type);
  const a = asset(t.assetId);
  return (
    <div className="flex items-center justify-between gap-3 px-1 py-2.5">
      <span className="flex min-w-0 items-center gap-3">
        <span
          className="grid size-11 shrink-0 place-items-center rounded-full"
          style={{ color, background: `color-mix(in srgb, ${color} 9.4%, transparent)` }}
        >
          <I />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-semibold">{t.title}</span>
          <span className="block text-[13px] leading-5 text-muted">{dateTime(t.at)}</span>
        </span>
      </span>
      <span className="shrink-0 font-bold">
        {t.sign > 0 ? "+" : t.sign < 0 ? "−" : ""}
        {fa(t.amount, a.decimals)} {a.unit}
      </span>
    </div>
  );
}
