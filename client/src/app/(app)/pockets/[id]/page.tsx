"use client";
import { useParams } from "next/navigation";
import { useState } from "react";
import * as Ic from "@/components/Icons";
import { ActionTile, Banner, Button, Empty, LinkButton, Page, PageHead } from "@/components/ui";
import { TxRow } from "@/features/activity/TxRow";
import { CardFace, pocketInfo } from "@/features/pockets/PocketCard";
import { STATE_LABEL } from "@/features/wallet/selectors";
import { date, daysUntil, fa, rial } from "@/lib/format";
import { PRODUCT_SITES, asset } from "@/lib/seed";
import { useWallet, valueOf } from "@/lib/store";
import type { Pocket } from "@/lib/types";

function pocketActions(p: Pocket): { in: string; out?: string } {
  if (p.id === "amian") return { in: "/pay", out: "/withdraw?from=claimable" };
  if (p.id === "qatreh") return { in: "/give" };
  return { in: `/pockets/${p.id}/move?mode=in`, out: `/pockets/${p.id}/move?mode=out` };
}

export default function PocketDetail() {
  const { id } = useParams<{ id: string }>();
  const { state, lockPocket } = useWallet();
  const [ask, setAsk] = useState(false);
  const p = state.pockets.find((x) => x.id === id);
  if (!p)
    return (
      <Page>
        <Empty
          title="این جیب پیدا نشد."
          action={<LinkButton href="/pockets">همه‌ی جیب‌ها</LinkButton>}
        />
      </Page>
    );
  const hs = state.holdings.filter((h) => h.pocketId === p.id);
  const info = pocketInfo(p, state.holdings);
  const txs = state.txs.filter((t) => t.pocketName === p.name || t.pockets?.includes(p.name));
  const act = pocketActions(p);
  const site = PRODUCT_SITES[p.id];

  return (
    <Page>
      <PageHead back="/pockets" title={p.name} />
      <div className="pocket-open mx-auto max-w-sm pt-6">
        <CardFace
          big
          name={p.name}
          value={fa(info.v)}
          note={info.note}
          color={p.color}
          icon={p.icon}
          goalPct={info.goalPct}
          locked={info.locked}
        />
      </div>
      {p.goalRial && (
        <p className="mt-2 text-center text-sm text-muted">
          {fa(Math.min(100, (info.v / p.goalRial) * 100))}٪ از هدف {rial(p.goalRial)}
        </p>
      )}

      <div className="stagger mt-5 flex gap-2.5">
        <ActionTile href={act.in} label="واریز" icon={Ic.Plus} />
        {act.out !== undefined && (
          <ActionTile
            href={act.out}
            label="برداشت"
            icon={Ic.Up}
            disabled={info.locked ? `قفل تا ${date(p.lockedUntil!)}` : undefined}
          />
        )}
        {p.type === "goal" && !info.locked && (
          <ActionTile tone="soft" label="قفل کردن" icon={Ic.Lock} onClick={() => setAsk(!ask)} />
        )}
      </div>
      {info.locked && (
        <p className="mt-2 text-center text-[13px] text-muted">
          برداشت تا {date(p.lockedUntil!)} بسته است؛ واریز آزاد است.
        </p>
      )}
      {ask && !info.locked && (
        <div className="mt-3">
          <Banner
            tone="warn"
            action={
              <div className="flex flex-wrap gap-2">
                {[3, 6, 12].map((m) => (
                  <Button
                    key={m}
                    variant="ghost"
                    onClick={() => {
                      lockPocket(p.id, new Date(Date.now() + m * 30 * 864e5).toISOString());
                      setAsk(false);
                    }}
                  >
                    {fa(m)} ماه
                  </Button>
                ))}
              </div>
            }
          >
            تا پایان این مدت نمی‌توانید از این جیب برداشت کنید.
          </Banner>
        </div>
      )}
      {site && (
        <a
          href={site}
          target="_blank"
          rel="noreferrer"
          className="press mt-3 flex min-h-12 items-center justify-center gap-2 rounded-full border-2 border-lapis font-bold text-lapis"
        >
          ورود به سایت {p.name === "کریمان" ? "کریمان" : "امیان"}
          <Ic.Back width={16} height={16} className="rotate-180" />
        </a>
      )}

      <section className="mt-7">
        <h2 className="mb-1 text-lg font-extrabold">موجودی</h2>
        {hs.length === 0 ? (
          <Empty title="این جیب خالی است." action={<LinkButton href={act.in}>واریز</LinkButton>} />
        ) : (
          <ul className="stagger">
            {hs.map((h) => {
              const a = asset(h.assetId);
              return (
                <li key={h.id} className="border-b border-line py-3 last:border-b-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="flex items-center gap-2 font-semibold">
                      <span className={`st st-${h.state} inline-block h-3 w-5 rounded-sm`} />
                      {a.short}، {STATE_LABEL[h.state]}
                    </span>
                    <span className="shrink-0 font-bold">
                      {fa(h.amount, a.decimals)} {a.unit}
                    </span>
                  </div>
                  <p className="text-[13px] text-muted">
                    {a.kind !== "rial" && `${rial(valueOf(h))}. `}
                    {h.unlockAt &&
                      `آزاد شدن: ${date(h.unlockAt)} (${fa(daysUntil(h.unlockAt))} روز دیگر). `}
                    {h.note}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="mt-6">
        <h2 className="mb-1 text-lg font-extrabold">گردش</h2>
        {txs.length ? (
          <div className="stagger">
            {txs.map((t) => (
              <TxRow key={t.id} t={t} view={hs[0]?.assetId} />
            ))}
          </div>
        ) : (
          <Empty title="هنوز تراکنشی ندارد." />
        )}
      </section>
    </Page>
  );
}
