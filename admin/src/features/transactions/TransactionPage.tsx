"use client";
import { faDigits } from "@amin/fa-kit";
import {
  Banner,
  ButtonLink,
  Card,
  DataTable,
  JalaliDate,
  JsonBlock,
  KeyValue,
  Ltr,
  Money,
  PageHeader,
  Spinner,
  type Column,
} from "@/components/ui";
import { t } from "@/copy/fa";
import { can, useMe } from "@/features/auth/hooks";
import { DisputeStatusPill } from "@/features/disputes/DisputesTable";
import { QueryErrorState } from "@/features/errors/QueryErrorState";
import type { AdminTransaction } from "@/lib/api/types";
import { useTransaction } from "./hooks";

type Entry = AdminTransaction["entries"][number];
type Link = AdminTransaction["related"][number];

function TxLink({ link }: { link: Link }) {
  return (
    <ButtonLink variant="ghost" className="min-h-8 px-2" href={`/transactions/${link.ref}`}>
      <Ltr className="font-mono">{link.ref}</Ltr>
      <Ltr className="text-muted">{link.type}</Ltr>
    </ButtonLink>
  );
}

/** One transaction: both sides of the posting and the operation behind it. Nothing here can change it. */
export function TransactionPage({ txRef }: { txRef: string }) {
  const x = t.transactions;
  const me = useMe();
  const allowed = can(me.data, "tx.read");
  const found = useTransaction(txRef, allowed);

  if (!allowed) {
    return (
      <>
        <PageHeader title={x.detail} />
        <Banner tone="warn">{t.forbidden}</Banner>
      </>
    );
  }
  if (found.isPending) return <Spinner label={t.loading} />;
  if (found.isError) {
    return <QueryErrorState error={found.error} onRetry={() => found.refetch()} />;
  }
  const tx = found.data;
  const mayReadUsers = can(me.data, "users.read");

  const owner = (e: Entry) => {
    if (e.ownerKind === "system") return x.systemOwner;
    if (e.ownerKind === "org" || !e.userId) return x.orgOwner;
    return mayReadUsers ? (
      <ButtonLink variant="ghost" className="min-h-8 px-2" href={`/users/${e.userId}`}>
        {x.customerOwner}
      </ButtonLink>
    ) : (
      <Ltr className="font-mono">{e.userId}</Ltr>
    );
  };

  const columns: Column<Entry & { row: string }>[] = [
    { id: "owner", header: x.owner, cell: owner },
    { id: "pocket", header: x.pocket, cell: (e) => e.pocketName },
    { id: "asset", header: x.asset, cell: (e) => e.assetName ?? <Ltr>{e.assetId}</Ltr> },
    { id: "state", header: x.state, cell: (e) => t.balanceState[e.state] ?? e.state },
    {
      id: "amount",
      header: x.amount,
      cell: (e) => (
        <Money minor={e.amountMinor} decimals={e.decimals} unit={e.unit ?? ""} showPlus />
      ),
    },
  ];

  return (
    <>
      <PageHeader title={x.detail} description={<Ltr className="font-mono">{tx.ref}</Ltr>} />
      <div className="flex flex-col gap-4">
        <Card title={x.summary}>
          <KeyValue
            items={[
              { label: x.ref, value: <Ltr className="font-mono">{tx.ref}</Ltr> },
              { label: x.type, value: <Ltr>{tx.type}</Ltr> },
              { label: x.created, value: <JalaliDate value={tx.createdAt} /> },
              ...(tx.reverses ? [{ label: x.reverses, value: <TxLink link={tx.reverses} /> }] : []),
              ...(tx.reversedBy
                ? [{ label: x.reversedBy, value: <TxLink link={tx.reversedBy} /> }]
                : []),
              { label: x.meta, value: <JsonBlock value={tx.meta} label={x.meta} /> },
            ]}
          />
        </Card>

        <Card title={x.entries}>
          <DataTable
            caption={x.entries}
            columns={columns}
            rows={tx.entries.map((e, i) => ({ ...e, row: String(i) }))}
            rowKey={(e) => e.row}
          />
        </Card>

        <Card title={x.operation}>
          {tx.operation ? (
            <KeyValue
              items={[
                {
                  label: x.operationId,
                  value: <Ltr className="font-mono">{tx.operation.id}</Ltr>,
                },
                { label: x.type, value: <Ltr>{tx.operation.type}</Ltr> },
                { label: x.operationStatus, value: <Ltr>{tx.operation.status}</Ltr> },
                {
                  label: x.rialValue,
                  value: tx.operation.amountRialMinor ? (
                    <Money minor={tx.operation.amountRialMinor} />
                  ) : (
                    t.none
                  ),
                },
                { label: x.created, value: <JalaliDate value={tx.operation.createdAt} /> },
                {
                  label: x.request,
                  value: <JsonBlock value={tx.operation.request} label={x.request} />,
                },
                {
                  label: x.result,
                  value: <JsonBlock value={tx.operation.result} label={x.result} />,
                },
              ]}
            />
          ) : (
            <p className="text-muted">{x.noOperation}</p>
          )}
          {tx.related.length > 0 ? (
            <div className="mt-3">
              <h3 className="font-semibold">{x.related}</h3>
              <ul>
                {tx.related.map((r) => (
                  <li key={r.ref}>
                    <TxLink link={r} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>

        {tx.disputes === null ? null : (
          <Card title={x.disputes}>
            {tx.disputes.length === 0 ? (
              <p className="text-muted">{x.noDisputes}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {tx.disputes.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-2">
                    <ButtonLink variant="ghost" className="min-h-8 px-2" href={`/disputes/${d.id}`}>
                      {t.disputes.number(faDigits(d.caseNo))}
                    </ButtonLink>
                    <span>{d.subject}</span>
                    <DisputeStatusPill status={d.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>
    </>
  );
}
