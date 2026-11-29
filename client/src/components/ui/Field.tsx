"use client";
import { createContext, useContext, useId, type ComponentProps, type ReactNode } from "react";

type FieldIds = { id: string; hintId: string; hasHint: boolean };
const FieldContext = createContext<FieldIds | null>(null);

/** Id and description wiring that a control inherits from the enclosing `Field`. */
export function useFieldIds() {
  const f = useContext(FieldContext);
  return f
    ? { id: f.id, "aria-describedby": f.hasHint ? f.hintId : undefined, labelled: true }
    : { id: undefined, "aria-describedby": undefined, labelled: false };
}

/**
 * Label + control + hint. The default mode links the label to a single control (`TextInput`,
 * `Select`, `AmountInput`). Use `group` for compound controls (pickers, chips, swatches): it
 * renders a fieldset with a legend instead.
 */
export function Field({
  label,
  hint,
  group = false,
  children,
}: {
  label: string;
  hint?: ReactNode;
  group?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  if (group)
    return (
      <fieldset className="mb-4">
        <legend className="mb-1.5 block text-sm font-semibold">{label}</legend>
        {children}
        {hint && <span className="mt-1 block text-[13px] text-muted">{hint}</span>}
      </fieldset>
    );
  return (
    <FieldContext value={{ id, hintId, hasHint: !!hint }}>
      <div className="mb-4">
        <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
          {label}
        </label>
        {children}
        {hint && (
          <span id={hintId} className="mt-1 block text-[13px] text-muted">
            {hint}
          </span>
        )}
      </div>
    </FieldContext>
  );
}

const control =
  "min-h-13 w-full rounded-2xl border border-line bg-white px-4 text-[16px] text-ink placeholder:text-muted/60 focus:border-lapis";

export function TextInput({ className = "", ...p }: ComponentProps<"input">) {
  const f = useFieldIds();
  return (
    <input
      {...p}
      id={p.id ?? f.id}
      aria-describedby={p["aria-describedby"] ?? f["aria-describedby"]}
      className={`${control} ${className}`}
    />
  );
}

export function Select({ className = "", ...p }: ComponentProps<"select">) {
  const f = useFieldIds();
  return (
    <select
      {...p}
      id={p.id ?? f.id}
      aria-describedby={p["aria-describedby"] ?? f["aria-describedby"]}
      className={`${control} ${className}`}
    />
  );
}
