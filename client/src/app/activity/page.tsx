"use client";
import { useMemo, useState } from "react";
import { Button, Empty, Page, PageHead, TxRow, inputCls } from "@/components/ui";
import { useWallet } from "@/lib/store";
import { asset } from "@/lib/seed";
import { toCsv } from "@/lib/csv";
import type { Tx } from "@/lib/types";

const KIND: Record<string, string> = {
  rial: "ریال",
  usd: "دلار",
  gold: "طلا",
  crypto: "رمزارز",
  fund: "صندوق",
  amian: "امیان",
  qatreh: "کریمان",
};
const TYPE: Record<Tx["type"], string> = {
  topup: "شارژ",
  withdraw: "برداشت",
  invest: "سرمایه‌گذاری",
  donate: "کمک",
  waqf: "وقف",
  profit: "سود",
  move: "جابه‌جایی",
  convert: "تبدیل",
  gold_buy: "خرید",
  gold_sell: "فروش",
  migration: "انتقال",
  refund: "بازگشت",
  qr: "پرداخت",
  gift: "هدیه",
};
const STATUS: Partial<Record<Tx["status"], string>> = {
  pending: "در_انتظار",
  failed: "ناموفق",
  returned: "برگشتی",
};

function tagsOf(t: Tx) {
  const tags = new Set<string>([TYPE[t.type]]);
  for (const id of [t.assetId, t.rel])
    if (id) {
      const k = KIND[asset(id).kind];
      if (k) tags.add(k);
    }
  for (const p of [t.pocketName, ...(t.pockets ?? [])])
    if (p && p !== "کیف اصلی") tags.add(p.replace(/\s/g, "_"));
  if (STATUS[t.status]) tags.add(STATUS[t.status]!);
  return [...tags];
}

function exportCsv(txs: Tx[]) {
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

export default function Activity() {
  const { state } = useWallet();
  const [sel, setSel] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const all = useMemo(() => {
    const count = new Map<string, number>();
    state.txs.forEach((t) => tagsOf(t).forEach((x) => count.set(x, (count.get(x) ?? 0) + 1)));
    return [...count].sort((a, b) => b[1] - a[1]).map(([x]) => x);
  }, [state.txs]);
  const words = q
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.replace(/^#/, ""));
  const list = state.txs.filter((t) => {
    const tags = tagsOf(t);
    if (!sel.every((s) => tags.includes(s))) return false;
    return words.every(
      (w) =>
        t.title.includes(w) ||
        t.ref.toLowerCase().includes(w.toLowerCase()) ||
        tags.some((x) => x.includes(w)),
    );
  });
  const toggle = (x: string) => setSel(sel.includes(x) ? sel.filter((y) => y !== x) : [...sel, x]);

  return (
    <Page wide>
      <PageHead
        title="گردش حساب"
        sub="با برچسب‌ها یا جست‌وجو تراکنش‌ها را پیدا کنید."
        action={
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => exportCsv(list)}>
              خروجی Excel
            </Button>
            <Button variant="ghost" onClick={() => window.print()}>
              چاپ یا PDF
            </Button>
          </div>
        }
      />
      <input
        aria-label="جست‌وجو"
        className={`${inputCls} mb-3`}
        placeholder="جست‌وجو؛ مثلاً #طلا یا #روز_مبادا یا شناسه‌ی پیگیری"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="no-bar -mx-5 mb-4 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:px-0">
        {all.map((x) => (
          <button
            key={x}
            aria-pressed={sel.includes(x)}
            onClick={() => toggle(x)}
            className={`press shrink-0 rounded-full px-3.5 py-1.5 text-sm ${sel.includes(x) ? "pop bg-lapis font-semibold text-white" : "bg-lapis-soft text-lapis-deep"}`}
          >
            #{x}
          </button>
        ))}
      </div>
      {list.length ? (
        <div className="stagger">
          {list.map((t) => (
            <TxRow key={t.id} t={t} tags={tagsOf(t)} />
          ))}
        </div>
      ) : (
        <Empty
          title="تراکنشی با این برچسب‌ها نیست."
          action={
            <Button
              variant="ghost"
              onClick={() => {
                setSel([]);
                setQ("");
              }}
            >
              نمایش همه
            </Button>
          }
        />
      )}
    </Page>
  );
}
