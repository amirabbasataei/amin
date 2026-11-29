import type { CSSProperties } from "react";
import { Mark } from "@/components/Logo";
import { POCKET_COLORS } from "@/lib/pocket-colors";

export function GiftCard({
  value,
  unit,
  to,
  message,
  color,
  code,
}: {
  value: string;
  unit: string;
  to: string;
  message: string;
  color: string;
  code?: string;
}) {
  const c = POCKET_COLORS[color] ?? POCKET_COLORS.lapis;
  return (
    <div
      className="pcard pcard-shine flex min-h-52 flex-col justify-between rounded-[28px] p-6"
      style={
        {
          background: `linear-gradient(135deg, ${c.from}, ${c.to})`,
          "--shadow": c.from,
        } as CSSProperties
      }
    >
      <div className="relative flex items-center justify-between">
        <span className="text-lg font-black">کارت هدیه‌ی امین</span>
        <Mark size={34} light />
      </div>
      <div className="relative">
        <p className="text-[34px] font-black leading-tight">
          {value} <span className="text-base font-medium">{unit}</span>
        </p>
        <p className="truncate text-sm text-white/85">
          {to ? `برای ${to}` : "برای…"}
          {message ? `؛ ${message}` : ""}
        </p>
        {code && (
          <p className="mt-1 font-bold tracking-wider" dir="ltr">
            {code}
          </p>
        )}
      </div>
    </div>
  );
}
