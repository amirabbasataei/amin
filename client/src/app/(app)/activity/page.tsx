"use client";
import { useMemo, useState } from "react";
import { Button, ChipGroup, Empty, Page, PageHead, TextInput } from "@/components/ui";
import { exportCsv } from "@/features/activity/export-csv";
import { tagsOf } from "@/features/activity/tags";
import { TxRow } from "@/features/activity/TxRow";
import { useWallet } from "@/lib/store";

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
      <TextInput
        aria-label="جست‌وجو"
        className="mb-3"
        placeholder="جست‌وجو؛ مثلاً #طلا یا #روز_مبادا یا شناسه‌ی پیگیری"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <ChipGroup
        label="برچسب‌ها"
        variant="tag"
        className="no-bar -mx-5 mb-4 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:px-0"
        options={all.map((x) => ({ value: x, label: `#${x}` }))}
        selected={sel}
        onToggle={toggle}
      />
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
