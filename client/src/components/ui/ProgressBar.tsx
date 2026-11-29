const tones = {
  lapis: { track: "bg-lapis-soft", bar: "bg-lapis" },
  firoozeh: { track: "bg-lapis-soft", bar: "bg-firoozeh" },
  onDark: { track: "bg-white/25", bar: "bg-white" },
};

/** Animated horizontal progress. Pass `label` when the value carries meaning for screen readers. */
export function ProgressBar({
  pct,
  tone = "lapis",
  thin = false,
  label,
  className = "",
}: {
  pct: number;
  tone?: keyof typeof tones;
  thin?: boolean;
  label?: string;
  className?: string;
}) {
  const t = tones[tone];
  const v = Math.max(0, Math.min(100, pct));
  return (
    <div
      role={label ? "progressbar" : undefined}
      aria-label={label}
      aria-valuenow={label ? Math.round(v) : undefined}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? 100 : undefined}
      className={`overflow-hidden rounded-full ${thin ? "h-1" : "h-2"} ${t.track} ${className}`}
    >
      <div
        className={`bar-anim h-full ${tone === "onDark" ? "rounded-full" : ""} ${t.bar}`}
        style={{ width: `${v}%` }}
      />
    </div>
  );
}
