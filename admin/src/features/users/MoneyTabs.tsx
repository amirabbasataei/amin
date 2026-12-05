"use client";
import {
  Banner,
  ButtonLink,
  Card,
  DataTable,
  JalaliDate,
  KeyValue,
  Ltr,
  Money,
  Pager,
  StatusPill,
  type Column,
} from "@/components/ui";
import { t } from "@/copy/fa";
import { QueryErrorState } from "@/features/errors/QueryErrorState";
import type { UserDetail, UserTransactions } from "@/lib/api/types";
import { withParams } from "@/lib/params";
import { assetOf, pocketName } from "./display";
import { useUserTransactions } from "./hooks";

type Pocket = UserDetail["wallet"]["pockets"][number];
type Holding = UserDetail["wallet"]["holdings"][number];
type Transaction = UserTransactions["items"][number];

const stateName = (state: string) => t.balanceState[state] ?? state;

/** An amount of an asset, with its decimals and unit as the catalog defines them. */
function AssetAmount({
  user,
  assetId,
  minor,
  signed,
}: {
  user: UserDetail;
  assetId: string;
  minor: string;
  signed?: boolean;
}) {
  const asset = assetOf(user, assetId);
  return <Money minor={minor} decimals={asset.decimals} unit={asset.unit} showPlus={signed} />;
}

function Holdings({
  user,
  rows,
  caption,
  empty,
}: {
  user: UserDetail;
  rows: readonly Holding[];
  caption: string;
  empty: string;
}) {
  const w = t.userView.wallet;
  const columns: Column<Holding>[] = [
    { id: "asset", header: w.asset, cell: (h) => assetOf(user, h.assetId).name },
    { id: "pocket", header: w.pocket, cell: (h) => pocketName(user, h.pocketId) },
    { id: "state", header: w.state, cell: (h) => stateName(h.state) },
    {
      id: "amount",
      header: w.amount,
      cell: (h) => <AssetAmount user={user} assetId={h.assetId} minor={h.amountMinor} />,
    },
    { id: "unlock", header: w.unlockAt, cell: (h) => <JalaliDate value={h.unlockAt} /> },
  ];
  return (
    <DataTable caption={caption} columns={columns} rows={rows} rowKey={(h) => h.id} empty={empty} />
  );
}

export function WalletTab({ user }: { user: UserDetail }) {
  const w = t.userView.wallet;
  const { totals, pockets, holdings } = user.wallet;
  const rial = (minor: string) => <AssetAmount user={user} assetId="rial" minor={minor} />;

  const columns: Column<Pocket>[] = [
    {
      id: "name",
      header: w.pocket,
      cell: (p) => (
        <span className="flex flex-wrap items-center gap-2">
          {p.name}
          <StatusPill>{t.pocketKind[p.kind] ?? p.kind}</StatusPill>
        </span>
      ),
    },
    { id: "value", header: w.value, cell: (p) => (p.valueMinor ? rial(p.valueMinor) : t.none) },
    { id: "goal", header: w.goal, cell: (p) => (p.goalMinor ? rial(p.goalMinor) : t.none) },
    { id: "locked", header: w.lockedUntil, cell: (p) => <JalaliDate value={p.lockedUntil} /> },
  ];

  return (
    <div className="flex flex-col gap-4">
      {totals.complete ? null : <Banner tone="warn">{w.incomplete}</Banner>}
      <Card title={w.totals}>
        <KeyValue
          items={[
            { label: w.total, value: rial(totals.totalMinor) },
            { label: w.withdrawable, value: rial(totals.withdrawableMinor) },
            { label: w.giving, value: rial(totals.givingMinor) },
          ]}
        />
      </Card>
      <Card title={w.pockets}>
        <DataTable caption={w.pockets} columns={columns} rows={pockets} rowKey={(p) => p.id} />
      </Card>
      <Card title={w.holdings}>
        <Holdings user={user} rows={holdings} caption={w.holdings} empty={w.noHoldings} />
      </Card>
    </div>
  );
}

export function TransactionsTab({ user, cursor }: { user: UserDetail; cursor?: string }) {
  const allowed = user.transactions !== null;
  const list = useUserTransactions(user.profile.id, cursor, allowed);
  if (!allowed) return <Banner tone="warn">{t.userView.transactions.forbidden}</Banner>;

  const c = t.transactions.columns;
  const columns: Column<Transaction>[] = [
    {
      id: "ref",
      header: c.ref,
      cell: (x) => (
        <ButtonLink variant="ghost" className="min-h-8 px-2" href={`/transactions/${x.ref}`}>
          <Ltr className="font-mono">{x.ref}</Ltr>
        </ButtonLink>
      ),
    },
    { id: "type", header: c.type, cell: (x) => <Ltr>{x.type}</Ltr> },
    { id: "created", header: c.created, cell: (x) => <JalaliDate value={x.createdAt} /> },
    {
      id: "amounts",
      header: c.amounts,
      cell: (x) => (
        <ul>
          {x.entries.map((e, i) => (
            <li key={i}>
              <AssetAmount user={user} assetId={e.assetId} minor={e.amountMinor} signed />
              <span className="ms-2 text-muted">
                {pocketName(user, e.pocketId)}، {stateName(e.state)}
              </span>
            </li>
          ))}
        </ul>
      ),
    },
  ];
  const tabPath = `/users/${user.profile.id}`;
  const next = list.data?.nextCursor;
  return (
    <>
      <DataTable
        caption={t.userView.tabs.transactions}
        columns={columns}
        rows={list.data?.items ?? []}
        rowKey={(x) => x.ref}
        state={list.isPending ? "loading" : list.isError ? "error" : "ready"}
        empty={t.userView.transactions.empty}
        error={<QueryErrorState error={list.error} onRetry={() => list.refetch()} />}
      />
      <Pager
        firstHref={cursor ? withParams(tabPath, { tab: "transactions" }) : null}
        nextHref={next ? withParams(tabPath, { tab: "transactions", cursor: next }) : null}
      />
    </>
  );
}

/** مسدودی‌ها: what the ledger holds as blocked. Freeze requests themselves come with compliance (Phase 19). */
export function FreezesTab({ user }: { user: UserDetail }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted">{t.userView.freezes.intro}</p>
      <Holdings
        user={user}
        rows={user.wallet.holdings.filter((h) => h.state === "blocked")}
        caption={t.userView.tabs.freezes}
        empty={t.userView.freezes.empty}
      />
    </div>
  );
}
