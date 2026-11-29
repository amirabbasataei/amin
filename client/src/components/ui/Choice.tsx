"use client";
import { useId, type ButtonHTMLAttributes } from "react";

/** Full-width selectable row, used to pick one item from a list (e.g. a project). */
export function ChoiceRow({
  children,
  className = "",
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...p} className={`w-full text-start hover:text-lapis ${className}`}>
      {children}
    </button>
  );
}

/** Radio group drawn as cards. Put it inside `<Field group label="…">`. */
export function RadioCards<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly (readonly [T, string, string])[];
}) {
  const name = useId();
  return (
    <div className="grid grid-cols-2 gap-2">
      {options.map(([k, title, hint]) => (
        <label
          key={k}
          className={`cursor-pointer rounded-xl border p-3 ${value === k ? "border-lapis bg-lapis-soft" : "border-line"}`}
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={value === k}
            onChange={() => onChange(k)}
          />
          <span className="block font-semibold">{title}</span>
          <span className="block text-[13px] leading-5 text-muted">{hint}</span>
        </label>
      ))}
    </div>
  );
}
