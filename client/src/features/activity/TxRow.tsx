import Link from "next/link";
import type { Lookup } from "@/features/wallet/hooks";
import type { Transaction } from "@/lib/api/types";
import { formatJalali } from "@/lib/format";
import { amountText, headline, pocketNames } from "./summary";
import { txMeta } from "./tx-meta";

export function TxRow({
  t,
  lookup,
  prefer,
  tags,
}: {
  t: Transaction;
  lookup: Lookup;
  /** Which asset this screen is about, when the transaction touches more than one. */
  prefer?: (assetId: string) => boolean;
  tags?: string[];
}) {
  const { icon: I, color, label } = txMeta(t.type);
  const head = headline(t, prefer);
  return (
    <Link
      href={`/activity/${t.ref}`}
      className="press flex items-center justify-between gap-3 rounded-2xl px-1 py-2.5 hover:bg-sheet"
    >
      <span className="flex min-w-0 items-center gap-3">
        <span
          className="grid size-11 shrink-0 place-items-center rounded-full"
          style={{ color, background: `color-mix(in srgb, ${color} 9.4%, transparent)` }}
        >
          <I />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-semibold">{label}</span>
          <span className="block truncate text-[13px] leading-5 text-muted">
            {pocketNames(t, lookup).join("، ")} · {formatJalali(t.createdAt, "datetime")}
          </span>
          {tags && (
            <span className="mt-1 flex flex-wrap gap-1">
              {tags.map((x) => (
                <span
                  key={x}
                  className="rounded-full bg-lapis-soft px-2 text-[11px] leading-5 text-lapis-deep"
                >
                  #{x}
                </span>
              ))}
            </span>
          )}
        </span>
      </span>
      {head && (
        <span className="shrink-0 text-end">
          <span className={`block font-bold ${head.sign > 0 ? "text-good" : ""}`} dir="rtl">
            {amountText(head.assetId, head.amountMinor, head.sign, lookup)}
          </span>
        </span>
      )}
    </Link>
  );
}
