import type { ReactNode } from "react";

export type Tone = "info" | "warn" | "bad" | "good";
export const tones: Record<Tone, string> = {
  info: "bg-lapis-soft text-lapis-deep",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  good: "bg-good-soft text-good",
};

export function Banner({
  tone = "info",
  children,
  action,
}: {
  tone?: Tone;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      className={`mb-4 flex flex-wrap items-center justify-between gap-3 sheet-in rounded-2xl px-4 py-3 text-sm ${tones[tone]}`}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

export const Pill = ({ tone = "info", children }: { tone?: Tone; children: ReactNode }) => (
  <span
    className={`inline-block whitespace-nowrap rounded-full px-2.5 text-[12.5px] font-semibold leading-6 ${tones[tone]}`}
  >
    {children}
  </span>
);
