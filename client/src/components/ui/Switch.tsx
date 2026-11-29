"use client";

export function Switch({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-8 w-14 shrink-0 rounded-full transition-colors duration-300 ${on ? "bg-lapis" : "bg-line"}`}
    >
      <span
        className="absolute top-1 size-6 rounded-full bg-white shadow transition-all duration-300"
        style={{ insetInlineStart: on ? 28 : 4 }}
      />
    </button>
  );
}
