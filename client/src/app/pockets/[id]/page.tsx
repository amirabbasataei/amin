"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type ComponentType } from "react";
import { CardFace, pocketInfo } from "@/components/PocketCard";
import * as Ic from "@/components/Icons";
import {
  Banner,
  Button,
  Empty,
  LinkBtn,
  Page,
  PageHead,
  STATE_LABEL,
  TxRow,
} from "@/components/ui";
import { useWallet, valueOf } from "@/lib/store";
import { PRODUCT_SITES, asset } from "@/lib/seed";
import { date, daysUntil, fa, rial } from "@/lib/format";
import type { Pocket } from "@/lib/types";

function pocketActions(p: Pocket): { in: string; out?: string } {
  if (p.id === "amian") return { in: "/pay", out: "/withdraw?from=claimable" };
  if (p.id === "qatreh") return { in: "/give" };
  return { in: `/pockets/${p.id}/move?mode=in`, out: `/pockets/${p.id}/move?mode=out` };
}

function Action({
  href,
  label,
  icon: I,
  disabled,
}: {
  href?: string;
  label: string;
  icon: ComponentType<React.SVGProps<SVGSVGElement>>;
  disabled?: string;
}) {
  const inner = (
    <>
      <span
        className={`grid size-11 place-items-center rounded-full ${disabled ? "bg-line text-muted" : "bg-lapis text-white"}`}
      >
        {disabled ? <Ic.Lock /> : <I />}
      </span>
      {label}
    </>
  );
  if (!href || disabled)
    return (
      <span
        title={disabled}
        aria-disabled
        className="flex flex-1 flex-col items-center gap-1.5 rounded-3xl bg-sheet py-3 text-sm font-bold text-muted"
      >
        {inner}
      </span>
    );
  return (
    <Link
      href={href}
      className="press flex flex-1 flex-col items-center gap-1.5 rounded-3xl bg-sheet py-3 text-sm font-bold"
    >
      {inner}
    </Link>
  );
}

export default function PocketDetail() {
  const { id } = useParams<{ id: string }>();
  const { state, lockPocket } = useWallet();
  const [ask, setAsk] = useState(false);
  const p = state.pockets.find((x) => x.id === id);
  if (!p)
    return (
      <Page>
        <Empty title="این جیب پیدا نشد." action={<LinkBtn href="/pockets">همه‌ی جیب‌ها</LinkBtn>} />
      </Page>
    );
  const hs = state.holdings.filter((h) => h.pocketId === p.id);
  const info = pocketInfo(p, state.holdings);
  const txs = state.txs.filter((t) => t.pocketName === p.name || t.pockets?.includes(p.name));
  const down =
    (p.product === "amian" && state.scenario.amianDown) ||
    (p.product === "qatreh" && state.scenario.qatrehDown);
  const act = pocketActions(p);
  const site = PRODUCT_SITES[p.id];

  return (
    <Page>
      <PageHead back="/pockets" title={p.name} />
      {down && (
        <Banner tone="warn">این بخش موقتاً در دسترس نیست. موجودی نمایش‌داده‌شده معتبر است.</Banner>
      )}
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
        <Action href={act.in} label="واریز" icon={Ic.Plus} />
        {act.out !== undefined && (
          <Action
            href={act.out}
            label="برداشت"
            icon={Ic.Up}
            disabled={info.locked ? `قفل تا ${date(p.lockedUntil!)}` : undefined}
          />
        )}
        {p.type === "goal" && !info.locked && (
          <button
            onClick={() => setAsk(!ask)}
            className="press flex flex-1 flex-col items-center gap-1.5 rounded-3xl bg-sheet py-3 text-sm font-bold"
          >
            <span className="grid size-11 place-items-center rounded-full bg-lapis-soft text-lapis-deep">
              <Ic.Lock />
            </span>
            قفل کردن
          </button>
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
          <Empty title="این جیب خالی است." action={<LinkBtn href={act.in}>واریز</LinkBtn>} />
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
