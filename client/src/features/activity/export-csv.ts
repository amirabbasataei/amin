import type { Lookup } from "@/features/wallet/hooks";
import { STATE_LABEL } from "@/features/wallet/state-label";
import type { Transaction } from "@/lib/api/types";
import { toCsv } from "@/lib/csv";
import { minorToDecimalString } from "@/lib/format";
import { tagsOf } from "./tags";
import { txMeta } from "./tx-meta";

/** One line per entry of the customer's own pockets; amounts are plain signed decimals. */
export function transactionsCsv(txs: readonly Transaction[], lookup: Lookup): string {
  return toCsv(
    ["شناسه", "نوع", "مقدار", "واحد", "وضعیت", "جیب", "زمان", "برچسب‌ها"],
    txs.flatMap((t) =>
      t.entries.map((e) => {
        const a = lookup.asset(e.assetId);
        return [
          t.ref,
          txMeta(t.type).label,
          a ? minorToDecimalString(e.amountMinor, a.decimals) : "",
          a?.unit ?? e.assetId,
          STATE_LABEL[e.state],
          lookup.pocket(e.pocketId)?.name ?? "",
          t.createdAt,
          tagsOf(t, lookup).join(" "),
        ];
      }),
    ),
  );
}

/** Downloads the given transactions as a CSV statement (Excel-friendly, BOM-prefixed). */
export function exportCsv(txs: readonly Transaction[], lookup: Lookup) {
  const url = URL.createObjectURL(
    new Blob(["﻿" + transactionsCsv(txs, lookup)], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "amin-statement.csv";
  a.click();
  URL.revokeObjectURL(url);
}
