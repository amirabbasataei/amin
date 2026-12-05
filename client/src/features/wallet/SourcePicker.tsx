"use client";
import { useState } from "react";
import { rial } from "@/lib/format";
import { sourcesOf, useDemoStore } from "@/lib/store";
import type { Holding } from "@/lib/types";

export function SourcePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const { state } = useDemoStore();
  const [open, setOpen] = useState(false);
  const list = sourcesOf(state);
  const cur = list.find((h) => h.id === value);
  const name = (h: Holding) =>
    h.state === "claimable" ? "سود آماده" : state.pockets.find((p) => p.id === h.pocketId)?.name;
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press flex w-full items-center justify-between rounded-2xl bg-white px-4 py-3 text-start"
      >
        <span className="font-semibold">{cur ? name(cur) : "انتخاب کنید"}</span>
        <span className="text-sm text-muted">{cur ? rial(cur.amount) : ""}</span>
      </button>
    );
  return (
    <div className="stagger space-y-1">
      {list.map((h) => (
        <button
          key={h.id}
          type="button"
          onClick={() => {
            onChange(h.id);
            setOpen(false);
          }}
          className={`press flex w-full items-center justify-between rounded-2xl px-4 py-3 text-start ${h.id === value ? "bg-lapis text-white" : "bg-white"}`}
        >
          <span className="font-semibold">{name(h)}</span>
          <span className="text-sm">{rial(h.amount)}</span>
        </button>
      ))}
    </div>
  );
}
