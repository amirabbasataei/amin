/** نشان امین: شمسه‌ی هشت‌پر */
export function Mark({
  size = 34,
  light = false,
  spin = false,
}: {
  size?: number;
  light?: boolean;
  spin?: boolean;
}) {
  const fg = light ? "#fff" : "var(--color-lapis)";
  const hole = light ? "var(--color-lapis)" : "#fff";
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <g className={spin ? "mark-spin" : undefined}>
        <rect x="8" y="8" width="24" height="24" rx="2" fill={fg} />
        <rect x="8" y="8" width="24" height="24" rx="2" fill={fg} transform="rotate(45 20 20)" />
      </g>
      <circle cx="20" cy="20" r="6.5" fill={hole} />
      <circle cx="20" cy="20" r="2.6" fill="var(--color-firoozeh)" />
    </svg>
  );
}

export default function Logo({ light = false, size = 30 }: { light?: boolean; size?: number }) {
  return (
    <span className={`inline-flex items-center gap-2 ${light ? "text-white" : "text-lapis"}`}>
      <Mark size={size} light={light} />
      <span className="text-[24px] font-black leading-none">امین</span>
    </span>
  );
}
