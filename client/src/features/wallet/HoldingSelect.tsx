"use client";
import { Select } from "@/components/ui";
import { fa } from "@/lib/format";
import { asset } from "@/lib/seed";
import type { Holding } from "@/lib/types";
import { STATE_LABEL, usePocketName } from "./selectors";

/** Dropdown of balance rows: "[pocket، ]asset، state: amount unit". */
export function HoldingSelect({
  holdings,
  value,
  onChange,
  withPocket = false,
}: {
  holdings: Holding[];
  value: string;
  onChange: (id: string) => void;
  withPocket?: boolean;
}) {
  const pName = usePocketName();
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      {holdings.map((x) => {
        const ax = asset(x.assetId);
        return (
          <option key={x.id} value={x.id}>
            {withPocket ? `${pName(x.pocketId)}، ` : ""}
            {ax.short}، {STATE_LABEL[x.state]}: {fa(x.amount, ax.decimals)} {ax.unit}
          </option>
        );
      })}
    </Select>
  );
}
