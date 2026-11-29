"use client";
import { useParams } from "next/navigation";
import * as Ic from "@/components/Icons";
import { ActionTile, Empty, LinkButton, Page, PageHead } from "@/components/ui";
import { TxRow } from "@/features/activity/TxRow";
import { AssetCard, assetGroups, type AssetKey } from "@/features/assets/AssetCard";
import { fa, rial } from "@/lib/format";
import { asset } from "@/lib/seed";
import { ASSETS, useWallet, valueOf } from "@/lib/store";
import type { Tx } from "@/lib/types";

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

const touches = (t: Tx, key: AssetKey) => {
  const k = (id?: string) => (id ? asset(id).kind : undefined);
  if (key === "rial")
    return (
      (t.assetId === "rial" || t.rel === "rial") &&
      (t.pocketName === "کیف اصلی" ||
        t.pockets?.includes("کیف اصلی") ||
        t.type === "topup" ||
        t.type === "withdraw")
    );
  return k(t.assetId) === key || k(t.rel) === key;
};

export default function AssetPage() {
  const { id } = useParams<{ id: AssetKey }>();
  const { state } = useWallet();
  const g = assetGroups(state).find((x) => x.key === id);
  if (!g)
    return (
      <Page>
        <Empty
          title="این دارایی پیدا نشد."
          action={<LinkButton href="/assets">همه‌ی دارایی‌ها</LinkButton>}
        />
      </Page>
    );
  const act = actionsFor(g.key);
  const txs = state.txs.filter((t) => touches(t, g.key));
  const coins = ASSETS.filter((a) => a.kind === "crypto").map((a) => {
    const hs = state.holdings.filter((h) => h.pocketId === "main" && h.assetId === a.id);
    return {
      a,
      amount: hs.reduce((s, h) => s + h.amount, 0),
      value: hs.reduce((s, h) => s + valueOf(h), 0),
    };
  });
  const single = g.key === "usd" || g.key === "gold" ? asset(g.key) : null;

  return (
    <Page>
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

      {single && (
        <section className="sheet-in mt-5 rounded-3xl border border-line p-4">
          <h2 className="mb-1 font-extrabold">نرخ تبدیل به ریال</h2>
          <div className="flex items-baseline justify-between border-b border-line py-2">
            <span className="text-muted">هر {single.unit === "گرم" ? "گرم" : single.unit}</span>
            <b>{rial(single.priceRial)}</b>
          </div>
          <div className="flex items-baseline justify-between py-2">
            <span className="text-muted">ارزش موجودی شما</span>
            <b>{rial(g.rial)}</b>
          </div>
          <p className="text-[12px] text-muted">نرخ نمونه است.</p>
        </section>
      )}

      {g.key === "crypto" && (
        <section className="sheet-in mt-5 rounded-3xl border border-line p-4">
          <h2 className="mb-1 font-extrabold">رمزارزهای شما و نرخ تبدیل به ریال</h2>
          <ul>
            {coins.map(({ a, amount, value }) => (
              <li
                key={a.id}
                className="flex items-center gap-3 border-b border-line py-3 last:border-b-0"
              >
                <span
                  className="grid size-11 shrink-0 place-items-center rounded-full text-lg font-black text-white"
                  style={{
                    background: `radial-gradient(circle at 35% 30%, rgb(255 255 255 / .53) 0, ${COIN_COLOR[a.id]} 55%)`,
                  }}
                >
                  {COIN_SYM[a.id]}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex justify-between gap-2">
                    <b>{a.name}</b>
                    <b dir="ltr">
                      {fa(amount, a.decimals)} {a.short}
                    </b>
                  </span>
                  <span className="flex justify-between gap-2 text-[13px] text-muted">
                    <span>
                      هر {a.short}: {rial(a.priceRial)}
                    </span>
                    <span>{rial(value)}</span>
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-[12px] text-muted">نرخ‌ها نمونه‌اند.</p>
        </section>
      )}

      <section className="mt-6">
        <h2 className="mb-1 text-lg font-extrabold">گردش {g.label}</h2>
        {txs.length ? (
          <div className="stagger">
            {txs.map((t) => (
              <TxRow key={t.id} t={t} view={g.key} />
            ))}
          </div>
        ) : (
          <Empty title="هنوز گردشی ندارد." />
        )}
      </section>
    </Page>
  );
}
