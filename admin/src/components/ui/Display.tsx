import { formatAmount, formatJalali, type JalaliStyle } from "@amin/fa-kit";
import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

/** Left-to-right text (logins, e-mail addresses, references, IBANs) isolated inside Persian sentences. */
export function Ltr({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={cx("inline-block", className)}>
      {children}
    </bdi>
  );
}

/**
 * An amount from the server (a decimal string of minor units) with its unit. The digits are isolated so the
 * sign and separators never jump around in right-to-left text. Never pass a computed float.
 */
export function Money({
  minor,
  decimals = 0,
  unit,
  showPlus,
  className,
}: {
  minor: string;
  decimals?: number;
  unit?: string;
  showPlus?: boolean;
  className?: string;
}) {
  return (
    <span className={cx("whitespace-nowrap", className)}>
      <bdi dir="ltr" className="inline-block tabular-nums">
        {formatAmount(minor, decimals, { showPlus })}
      </bdi>
      {unit ? <span> {unit}</span> : null}
    </span>
  );
}

/** A UTC instant from the server shown in the Jalali calendar and Tehran time. */
export function JalaliDate({
  value,
  style = "datetime",
  className,
}: {
  value: string | null | undefined;
  style?: JalaliStyle;
  className?: string;
}) {
  if (!value || Number.isNaN(new Date(value).getTime()))
    return <span className={className}>—</span>;
  return (
    <time dateTime={value} className={className}>
      {formatJalali(value, style)}
    </time>
  );
}

const pillTones = {
  neutral: { cls: "bg-sheet text-muted", glyph: "•" },
  info: { cls: "bg-lapis-soft text-lapis-deep", glyph: "i" },
  good: { cls: "bg-good-soft text-good", glyph: "✓" },
  warn: { cls: "bg-warn-soft text-warn", glyph: "!" },
  bad: { cls: "bg-bad-soft text-bad", glyph: "✕" },
} as const;

/** A short status. The glyph keeps the meaning when colour is not seen (never colour alone). */
export function StatusPill({
  tone = "neutral",
  children,
}: {
  tone?: keyof typeof pillTones;
  children: ReactNode;
}) {
  const p = pillTones[tone];
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold",
        p.cls,
      )}
    >
      <span aria-hidden="true">{p.glyph}</span>
      {children}
    </span>
  );
}
