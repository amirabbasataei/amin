"use client";
import { fa, parseAmount, tomanHint } from "@/lib/format";
import { useFieldIds } from "./Field";

/** Big centered amount entry with Persian digits and optional quick-fill chips. */
export function AmountInput({
  value,
  onChange,
  unit = "ریال",
  decimals = 0,
  quick,
}: {
  value: string;
  onChange: (v: string) => void;
  unit?: string;
  decimals?: number;
  quick?: { label: string; v: number }[];
}) {
  const f = useFieldIds();
  const n = parseAmount(value);
  return (
    <div className="py-2 text-center">
      <div className="flex items-baseline justify-center gap-2 border-b-2 border-line pb-2 focus-within:border-lapis">
        <input
          id={f.id}
          aria-describedby={f["aria-describedby"]}
          aria-label={f.labelled ? undefined : "مبلغ"}
          className="w-full min-w-0 bg-transparent text-center text-[38px] font-extrabold text-ink outline-none placeholder:text-line"
          inputMode="decimal"
          value={value}
          placeholder="۰"
          onChange={(e) => {
            const raw = parseAmount(e.target.value);
            const trailing = /[.٫]\d*$/.test(e.target.value) && decimals > 0;
            onChange(!e.target.value ? "" : trailing ? e.target.value : fa(raw, decimals));
          }}
        />
        <span className="shrink-0 text-sm text-muted">{unit}</span>
      </div>
      <p className="mt-1.5 h-5 text-[13px] text-muted">
        {unit === "ریال" && n > 0 ? `معادل ${tomanHint(n)}` : ""}
      </p>
      {quick && (
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {quick.map((q) => (
            <button
              key={q.label}
              type="button"
              className="press rounded-full bg-lapis-soft px-4 py-1.5 text-[13px] font-semibold text-lapis-deep"
              onClick={() => onChange(fa(q.v, decimals))}
            >
              {q.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
