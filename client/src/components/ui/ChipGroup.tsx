import type { ReactNode } from "react";

const sizes = { md: "px-4 py-1.5 font-semibold", lg: "px-5 py-1.5 font-bold" };

export type ChipOption<T> = { value: T; label: ReactNode; ariaLabel?: string };

/**
 * Row of toggle chips. `selected` holds every pressed value: pass one value for single choice
 * (and replace it in `onToggle`) or several for multi choice.
 *  - `solid`: white chips (forms), `tag`: soft filter tags, `icon`: round icon-only choices.
 */
export function ChipGroup<T extends string | number>({
  label,
  options,
  selected,
  onToggle,
  variant = "solid",
  size = "md",
  className = "",
}: {
  label?: string;
  options: readonly ChipOption<T>[];
  selected: readonly T[];
  onToggle: (v: T) => void;
  variant?: "solid" | "tag" | "icon";
  size?: keyof typeof sizes;
  className?: string;
}) {
  return (
    <div
      role={label ? "group" : undefined}
      aria-label={label}
      className={`flex gap-2 ${className}`}
    >
      {options.map((o) => {
        const on = selected.includes(o.value);
        const cls =
          variant === "tag"
            ? `shrink-0 px-3.5 py-1.5 text-sm ${on ? "pop bg-lapis font-semibold text-white" : "bg-lapis-soft text-lapis-deep"}`
            : variant === "icon"
              ? `grid size-11 place-items-center ${on ? "pop bg-lapis text-white" : "bg-white text-ink"}`
              : `${sizes[size]} text-sm ${on ? "pop bg-lapis text-white" : "bg-white text-ink"}`;
        return (
          <button
            key={o.value}
            type="button"
            aria-label={o.ariaLabel}
            aria-pressed={on}
            onClick={() => onToggle(o.value)}
            className={`press rounded-full ${cls}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
