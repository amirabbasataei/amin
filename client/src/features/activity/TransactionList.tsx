"use client";
import { Button, Empty } from "@/components/ui";
import { Loaded } from "@/features/errors/QueryState";
import { useLookup, useTransactions, type TransactionFilter } from "@/features/wallet/hooks";
import type { Transaction } from "@/lib/api/types";
import { TxRow } from "./TxRow";

/** The newest transactions of a screen (all, one asset or one pocket), with "more" when there is more. */
export function TransactionList({
  filter,
  only,
  prefer,
  empty,
  more = true,
}: {
  filter: TransactionFilter;
  /** Narrows what the server cannot filter on (several assets at once); applied to what is loaded. */
  only?: (t: Transaction) => boolean;
  prefer?: (assetId: string) => boolean;
  empty: string;
  more?: boolean;
}) {
  const txs = useTransactions(filter);
  const lookup = useLookup();
  return (
    <Loaded queries={{ txs, lookup }}>
      {(data) => {
        const list = only ? data.txs.filter(only) : data.txs;
        return (
          <>
            {list.length ? (
              <div className="stagger">
                {list.map((t) => (
                  <TxRow key={t.ref} t={t} lookup={data.lookup} prefer={prefer} />
                ))}
              </div>
            ) : (
              <Empty title={empty} />
            )}
            {more && txs.hasNextPage && (
              <Button
                variant="ghost"
                className="mt-3 w-full"
                disabled={txs.isFetchingNextPage}
                onClick={() => void txs.fetchNextPage()}
              >
                نمایش بیشتر
              </Button>
            )}
          </>
        );
      }}
    </Loaded>
  );
}
