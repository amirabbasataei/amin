import Link from "next/link";
import { Pill, type Tone } from "@/components/ui";
import { dateTime, fa } from "@/lib/format";
import { asset } from "@/lib/seed";
import type { Tx } from "@/lib/types";
import { TX_META } from "./tx-meta";

const TX_STATUS: Record<Tx["status"], { label: string; tone: Tone }> = {
  done: { label: "انجام شد", tone: "good" },
  pending: { label: "در انتظار تأیید", tone: "warn" },
  failed: { label: "ناموفق", tone: "bad" },
  returned: { label: "برگشت‌خورده", tone: "bad" },
};
export const TxPill = ({ s }: { s: Tx["status"] }) => (
  <Pill tone={TX_STATUS[s].tone}>{TX_STATUS[s].label}</Pill>
);

export const txAmount = (t: Tx) => {
  const a = asset(t.assetId);
  return `${t.sign > 0 ? "+" : t.sign < 0 ? "−" : ""}${fa(t.amount, a.decimals)} ${a.unit}`;
};

/** مبلغ تراکنش از دید یک دارایی؛ برای طرف دیگر معامله علامت برعکس می‌شود */
export function txAmountFor(t: Tx, view?: string) {
  if (
    view &&
    t.rel &&
    t.relAmount !== undefined &&
    (t.rel === view || (view === "crypto" && asset(t.rel).kind === "crypto")) &&
    t.assetId !== view
  ) {
    const a = asset(t.rel);
    const sign = t.sign === 0 ? 1 : -t.sign;
    return { text: `${sign > 0 ? "+" : "−"}${fa(t.relAmount, a.decimals)} ${a.unit}`, sign };
  }
  return { text: txAmount(t), sign: t.sign };
}

export function TxRow({ t, view, tags }: { t: Tx; view?: string; tags?: string[] }) {
  const { icon: I, color } = TX_META[t.type];
  const amt = txAmountFor(t, view);
  return (
    <Link
      href={`/activity/${t.id}`}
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
          <span className="block truncate font-semibold">{t.title}</span>
          <span className="block text-[13px] leading-5 text-muted">{dateTime(t.at)}</span>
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
      <span className="shrink-0 text-end">
        <span className={`block font-bold ${amt.sign > 0 ? "text-good" : ""}`} dir="rtl">
          {amt.text}
        </span>
        {t.status !== "done" && <TxPill s={t.status} />}
      </span>
    </Link>
  );
}
