"use client";
import { useState } from "react";
import { formatAmount, formatAmountInput, formatTomanHint, parseAmountInput } from "@/lib/format";
import { useFieldIds } from "./Field";

/**
 * Big centered amount entry with Persian digits and optional quick-fill chips. `value` and `onChange` are
 * integer strings of minor units (`""` when empty), the form amounts take on the API; `decimals` is the
 * asset's. What is half typed ("۱٫") stays on screen while it still means the same value.
 */
export function AmountInput({
  value,
  onChange,
  unit = "ریال",
  decimals = 0,
  quick,
}: {
  value: string;
  onChange: (minor: string) => void;
  unit?: string;
  decimals?: number;
  quick?: { label: string; v: string }[];
}) {
  const f = useFieldIds();
  const [typed, setTyped] = useState("");
  const shown =
    parseAmountInput(typed, decimals) === value
      ? formatAmountInput(typed, decimals)
      : value
        ? formatAmount(value, decimals)
        : "";
  const toman = unit === "ریال" ? formatTomanHint(value) : "";
  return (
    <div className="py-2 text-center">
      <div className="flex items-baseline justify-center gap-2 border-b-2 border-line pb-2 focus-within:border-lapis">
        <input
          id={f.id}
          aria-describedby={f["aria-describedby"]}
          aria-label={f.labelled ? undefined : "مبلغ"}
          className="w-full min-w-0 bg-transparent text-center text-[38px] font-extrabold text-ink outline-none placeholder:text-line"
          inputMode="decimal"
          value={shown}
          placeholder="۰"
          onChange={(e) => {
            setTyped(e.target.value);
            onChange(parseAmountInput(e.target.value, decimals));
          }}
        />
        <span className="shrink-0 text-sm text-muted">{unit}</span>
      </div>
      <p className="mt-1.5 h-5 text-[13px] text-muted">{toman && `معادل ${toman}`}</p>
      {quick && (
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {quick.map((q) => (
            <button
              key={q.label}
              type="button"
              className="press rounded-full bg-lapis-soft px-4 py-1.5 text-[13px] font-semibold text-lapis-deep"
              onClick={() => {
                setTyped("");
                onChange(q.v);
              }}
            >
              {q.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
