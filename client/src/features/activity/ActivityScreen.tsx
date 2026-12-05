"use client";
import { useState } from "react";
import { Button, ChipGroup, Empty, Page, PageHead, TextInput } from "@/components/ui";
import { Loaded } from "@/features/errors/QueryState";
import { useLookup, useTransactions, type Lookup } from "@/features/wallet/hooks";
import type { Transaction } from "@/lib/api/types";
import { exportCsv } from "./export-csv";
import { matches, tagsOf } from "./tags";
import { TxRow } from "./TxRow";

function List({
  txs,
  lookup,
  hasMore,
  loadingMore,
  onMore,
}: {
  txs: Transaction[];
  lookup: Lookup;
  hasMore: boolean;
  loadingMore: boolean;
  onMore: () => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const count = new Map<string, number>();
  for (const t of txs) for (const x of tagsOf(t, lookup)) count.set(x, (count.get(x) ?? 0) + 1);
  const tags = [...count].sort((a, b) => b[1] - a[1]).map(([x]) => x);
  const list = txs.filter((t) => matches(t, lookup, selected, query));
  const toggle = (x: string) =>
    setSelected(selected.includes(x) ? selected.filter((y) => y !== x) : [...selected, x]);

  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        <Button variant="ghost" disabled={!list.length} onClick={() => exportCsv(list, lookup)}>
          خروجی Excel
        </Button>
        <Button variant="ghost" onClick={() => window.print()}>
          چاپ یا PDF
        </Button>
      </div>
      <TextInput
        aria-label="جست‌وجو"
        className="mb-3"
        placeholder="جست‌وجو؛ مثلاً #طلا یا شناسه‌ی پیگیری"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <ChipGroup
        label="برچسب‌ها"
        variant="tag"
        className="no-bar -mx-5 mb-4 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:px-0"
        options={tags.map((x) => ({ value: x, label: `#${x}` }))}
        selected={selected}
        onToggle={toggle}
      />
      {list.length ? (
        <div className="stagger">
          {list.map((t) => (
            <TxRow key={t.ref} t={t} lookup={lookup} tags={tagsOf(t, lookup)} />
          ))}
        </div>
      ) : txs.length ? (
        <Empty
          title="در موارد دریافت‌شده چیزی پیدا نشد."
          action={
            <Button
              variant="ghost"
              onClick={() => {
                setSelected([]);
                setQuery("");
              }}
            >
              نمایش همه
            </Button>
          }
        />
      ) : (
        <Empty title="هنوز تراکنشی ندارید." />
      )}
      {hasMore && (
        <>
          <p className="mt-3 text-center text-[13px] text-muted">
            جست‌وجو و خروجی فقط موارد دریافت‌شده را شامل می‌شود.
          </p>
          <Button variant="ghost" className="mt-2 w-full" disabled={loadingMore} onClick={onMore}>
            نمایش بیشتر
          </Button>
        </>
      )}
    </>
  );
}

export function ActivityScreen() {
  const txs = useTransactions({ limit: 50 });
  const lookup = useLookup();
  return (
    <Page wide>
      <PageHead title="گردش حساب" sub="با برچسب‌ها یا جست‌وجو تراکنش‌ها را پیدا کنید." />
      <Loaded queries={{ txs, lookup }}>
        {(data) => (
          <List
            txs={data.txs}
            lookup={data.lookup}
            hasMore={txs.hasNextPage}
            loadingMore={txs.isFetchingNextPage}
            onMore={() => void txs.fetchNextPage()}
          />
        )}
      </Loaded>
    </Page>
  );
}
