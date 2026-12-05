"use client";
import * as Ic from "@/components/Icons";
import { ActionTile, Empty, LinkButton, Page, PageHead } from "@/components/ui";
import { TransactionList } from "@/features/activity/TransactionList";
import { Loaded } from "@/features/errors/QueryState";
import { useAssets, usePockets, useWallet } from "@/features/wallet/hooks";
import type { Asset, Holding } from "@/lib/api/types";
import { formatAmount } from "@/lib/format";
import { sumMinor } from "@/lib/money";
import { AssetCard } from "./AssetCard";
import { assetGroups, valueOfHoldings, type AssetKey, type Group } from "./groups";

const COIN_COLOR: Record<string, string> = {
  btc: "var(--color-coin-btc)",
  eth: "var(--color-coin-eth)",
  usdt: "var(--color-coin-usdt)",
  ton: "var(--color-coin-ton)",
};
const COIN_SYM: Record<string, string> = { btc: "₿", eth: "Ξ", usdt: "₮", ton: "◆" };

function actionsFor(key: AssetKey) {
  if (key === "rial")
    return { in: "/topup", out: "/withdraw", conv: "/assets/rial/trade?mode=convert" };
  return {
    in: `/assets/${key}/trade?mode=buy`,
    out: `/assets/${key}/trade?mode=sell`,
    conv: `/assets/${key}/trade?mode=convert`,
  };
}

const rialText = (minor: string | null) =>
  minor === null ? "هنوز قیمت ندارد" : `${formatAmount(minor)} ریال`;

function Coins({ coins, holdings }: { coins: Asset[]; holdings: Holding[] }) {
  return (
    <section className="sheet-in mt-5 rounded-3xl border border-line p-4">
      <h2 className="mb-1 font-extrabold">رمزارزهای شما</h2>
      <ul>
        {coins.map((a) => {
          const mine = holdings.filter((h) => h.assetId === a.id);
          return (
            <li
              key={a.id}
              className="flex items-center gap-3 border-b border-line py-3 last:border-b-0"
            >
              <span
                aria-hidden
                className="grid size-11 shrink-0 place-items-center rounded-full text-lg font-black text-white"
                style={{
                  background: `radial-gradient(circle at 35% 30%, rgb(255 255 255 / .53) 0, ${COIN_COLOR[a.id] ?? "var(--color-lapis)"} 55%)`,
                }}
              >
                {COIN_SYM[a.id] ?? "•"}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex justify-between gap-2">
                  <b>{a.name}</b>
                  <b dir="ltr">
                    {formatAmount(sumMinor(mine.map((h) => h.amountMinor)), a.decimals)}{" "}
                    {a.shortName}
                  </b>
                </span>
                <span className="block text-end text-[13px] text-muted">
                  {rialText(valueOfHoldings(mine))}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function View({
  g,
  assets,
  holdings,
  mainPocketId,
}: {
  g: Group;
  assets: Asset[];
  holdings: Holding[];
  mainPocketId: string | undefined;
}) {
  const act = actionsFor(g.key);
  const kind = assets.filter((a) => a.kind === g.key);
  const ids = new Set(kind.map((a) => a.id));
  // One asset of the kind: the server filters. Several (crypto): what is loaded is narrowed here.
  const single = kind.length === 1 ? kind[0] : undefined;
  const filter = {
    ...(single ? { assetId: single.id } : {}),
    // Rial assets are the main pocket's money; other pockets have their own history.
    ...(g.key === "rial" && mainPocketId ? { pocketId: mainPocketId } : {}),
  };

  return (
    <>
      <PageHead title={g.label} back="/home" />
      <div className="mx-auto max-w-sm">
        <AssetCard g={g} big link={false} />
      </div>

      <div className="stagger mt-5 flex gap-2.5">
        <ActionTile href={act.in} label="واریز" icon={Ic.Plus} />
        <ActionTile href={act.out} label="برداشت" icon={Ic.Up} />
        <ActionTile href={act.conv} label="تبدیل" icon={Ic.Convert} />
      </div>
      {g.key !== "rial" && (
        <p className="mt-2 text-center text-[12.5px] text-muted">
          واریز با خرید از ریال و برداشت با فروش به ریال انجام می‌شود.
        </p>
      )}

      {(g.key === "usd" || g.key === "gold") && (
        <section className="sheet-in mt-5 rounded-3xl border border-line p-4">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-muted">ارزش موجودی شما</span>
            <b>{rialText(g.valueMinor)}</b>
          </div>
          {kind[0]?.statusNote && <p className="text-[12px] text-muted">{kind[0].statusNote}</p>}
        </section>
      )}

      {g.key === "crypto" && (
        <Coins coins={kind} holdings={holdings.filter((h) => h.pocketId === mainPocketId)} />
      )}

      <section className="mt-6">
        <h2 className="mb-1 text-lg font-extrabold">گردش {g.label}</h2>
        <TransactionList
          filter={filter}
          only={single ? undefined : (t) => t.entries.some((e) => ids.has(e.assetId))}
          prefer={(id) => ids.has(id)}
          empty="هنوز گردشی ندارد."
        />
      </section>
    </>
  );
}

export function AssetDetail({ id }: { id: string }) {
  const wallet = useWallet();
  const assets = useAssets();
  const pockets = usePockets();
  return (
    <Page>
      <Loaded queries={{ wallet, assets, pockets }}>
        {(data) => {
          const mainPocketId = data.pockets.find((p) => p.code === "main")?.id;
          const g = assetGroups(data.wallet.holdings, data.assets, mainPocketId).find(
            (x) => x.key === id,
          );
          return g ? (
            <View
              g={g}
              assets={data.assets}
              holdings={data.wallet.holdings}
              mainPocketId={mainPocketId}
            />
          ) : (
            <Empty
              title="این دارایی پیدا نشد."
              action={<LinkButton href="/assets">همه‌ی دارایی‌ها</LinkButton>}
            />
          );
        }}
      </Loaded>
    </Page>
  );
}
