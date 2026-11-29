import { toCsv } from "@/lib/csv";
import { asset } from "@/lib/seed";
import type { Tx } from "@/lib/types";
import { tagsOf } from "./tags";

/** Downloads the given transactions as a CSV statement (Excel-friendly, BOM-prefixed). */
export function exportCsv(txs: Tx[]) {
  const csv = toCsv(
    ["شناسه", "عنوان", "مقدار", "واحد", "کارمزد", "وضعیت", "جیب", "زمان", "برچسب‌ها"],
    txs.map((t) => [
      t.ref,
      t.title,
      t.sign * t.amount,
      asset(t.assetId).unit,
      t.fee,
      t.status,
      t.pocketName,
      t.at,
      tagsOf(t).join(" "),
    ]),
  );
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "amin-statement.csv";
  a.click();
  URL.revokeObjectURL(url);
}
