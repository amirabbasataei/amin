"use client";
import { useRef, type KeyboardEvent, type ReactNode } from "react";

const shapes = {
  soft: {
    box: "rounded-xl",
    tab: "rounded-lg font-semibold",
    on: "bg-sheet",
    off: "text-lapis-deep",
  },
  pill: {
    box: "rounded-full",
    tab: "rounded-full font-bold",
    on: "bg-white text-lapis-deep",
    off: "text-lapis-deep/70",
  },
};

/**
 * Two-or-more way switch implemented as ARIA tabs (arrow keys, Home/End, roving tabindex).
 * Wrap the content it controls in `SegmentedPanel` with the same `id`.
 */
export function SegmentedControl<T extends string>({
  id,
  label,
  value,
  onChange,
  options,
  shape = "soft",
  className = "",
}: {
  id: string;
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: readonly (readonly [T, string])[];
  shape?: keyof typeof shapes;
  className?: string;
}) {
  const s = shapes[shape];
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = options.findIndex(([v]) => v === value);
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const step =
      e.key === "ArrowRight" ? (rtl ? -1 : 1) : e.key === "ArrowLeft" ? (rtl ? 1 : -1) : 0;
    let next = i + step;
    if (e.key === "Home") next = 0;
    else if (e.key === "End") next = options.length - 1;
    else if (!step) return;
    next = (next + options.length) % options.length;
    e.preventDefault();
    const target = options[next];
    if (target) onChange(target[0]);
    refs.current[next]?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label={label}
      className={`grid grid-flow-col auto-cols-fr gap-1 bg-lapis-soft p-1 ${s.box} ${className}`}
    >
      {options.map(([v, l], i) => (
        <button
          key={v}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="tab"
          id={`${id}-tab-${v}`}
          aria-selected={value === v}
          aria-controls={`${id}-panel`}
          tabIndex={value === v ? 0 : -1}
          onClick={() => onChange(v)}
          onKeyDown={move}
          className={`min-h-10 text-sm ${s.tab} ${value === v ? s.on : s.off}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export function SegmentedPanel({
  id,
  value,
  children,
}: {
  id: string;
  value: string;
  children: ReactNode;
}) {
  return (
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${value}`}>
      {children}
    </div>
  );
}
