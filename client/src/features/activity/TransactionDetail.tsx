"use client";
import { Card, Empty, KeyValueList, LinkButton, Page, PageHead } from "@/components/ui";
import { Loaded } from "@/features/errors/QueryState";
import { useLookup, useTransaction } from "@/features/wallet/hooks";
import { STATE_LABEL } from "@/features/wallet/state-label";
import { isApiError } from "@/lib/api/problem";
import { formatJalali } from "@/lib/format";
import { amountText } from "./summary";
import { txMeta } from "./tx-meta";

/** One transaction as the server shows it to this customer: only their own entries. */
export function TransactionDetail({ txRef }: { txRef: string }) {
  const tx = useTransaction(txRef);
  const lookup = useLookup();
  // Someone else's reference and one that does not exist are the same 404.
  const missing = isApiError(tx.error) && tx.error.status === 404;
  return (
    <Page>
      {missing ? (
        <Empty
          title="این تراکنش پیدا نشد."
          action={<LinkButton href="/activity">گردش حساب</LinkButton>}
        />
      ) : (
        <Loaded queries={{ tx, lookup }}>
          {(data) => (
            <>
              <PageHead back="/activity" title={txMeta(data.tx.type).label} />
              <Card>
                <KeyValueList
                  rows={[
                    ...data.tx.entries.map((e) => ({
                      k: `${data.lookup.pocket(e.pocketId)?.name ?? "جیب"}، ${STATE_LABEL[e.state]}`,
                      v: amountText(
                        e.assetId,
                        e.amountMinor.replace(/^-/, ""),
                        e.amountMinor.startsWith("-") ? -1 : 1,
                        data.lookup,
                      ),
                      strong: true,
                    })),
                    { k: "زمان", v: formatJalali(data.tx.createdAt, "datetime") },
                    { k: "شناسه‌ی پیگیری", v: <bdi dir="ltr">{data.tx.ref}</bdi> },
                  ]}
                />
              </Card>
              <p className="mt-4 text-center text-[13px] text-muted">
                ثبت اختلاف از داخل برنامه به‌زودی فعال می‌شود.
              </p>
            </>
          )}
        </Loaded>
      )}
    </Page>
  );
}
