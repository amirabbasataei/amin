"use client";
import { useState } from "react";
import * as Ic from "@/components/Icons";
import { ActionTile, Empty, LinkButton, Page, PageHead } from "@/components/ui";
import { TransactionList } from "@/features/activity/TransactionList";
import { Loaded } from "@/features/errors/QueryState";
import { problemText } from "@/features/errors/problem-text";
import { useAssets, usePockets, useWallet } from "@/features/wallet/hooks";
import { STATE_LABEL } from "@/features/wallet/state-label";
import type { Asset, Holding, Pocket } from "@/lib/api/types";
import { formatAmount, formatJalali } from "@/lib/format";
import { PRODUCT_SITES } from "@/lib/product-sites";
import { LockPanel } from "./LockPanel";
import { CardFace, pocketInfo, pocketValue } from "./PocketCard";

const SOON = "به‌زودی فعال می‌شود";

function HoldingRow({ h, asset }: { h: Holding; asset: Asset | undefined }) {
  return (
    <li className="border-b border-line py-3 last:border-b-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex items-center gap-2 font-semibold">
          <span className={`st st-${h.state} inline-block h-3 w-5 rounded-sm`} />
          {asset?.shortName ?? h.assetId}، {STATE_LABEL[h.state]}
        </span>
        <span className="shrink-0 font-bold">
          {asset ? `${formatAmount(h.amountMinor, asset.decimals)} ${asset.unit}` : "—"}
        </span>
      </div>
      <p className="text-[13px] text-muted">
        {asset &&
          asset.kind !== "rial" &&
          (h.valueMinor === null ? "هنوز قیمت ندارد. " : `${formatAmount(h.valueMinor)} ریال. `)}
        {h.unlockAt && `آزاد شدن: ${formatJalali(h.unlockAt)}.`}
      </p>
    </li>
  );
}

function View({
  p,
  holdings,
  assets,
}: {
  p: Pocket;
  holdings: Holding[];
  assets: readonly Asset[];
}) {
  const [locking, setLocking] = useState(false);
  const info = pocketInfo(p, holdings);
  const mine = holdings.filter((h) => h.pocketId === p.id);
  const lock = p.kind === "goal" ? p.allowedActions.find((a) => a.action === "lock") : undefined;
  const lockLabel = p.lockedUntil ? "تمدید قفل" : "قفل کردن";
  const lockRefusal = lock && !lock.allowed && lock.reason ? problemText(lock.reason) : null;
  const site = p.code ? PRODUCT_SITES[p.code] : undefined;

  return (
    <>
      <PageHead back="/pockets" title={p.name} />
      <div className="pocket-open mx-auto max-w-sm pt-6">
        <CardFace
          big
          name={p.name}
          value={pocketValue(p)}
          note={info.note}
          color={p.color ?? "lapis"}
          icon={p.icon ?? "gift"}
          goalPct={info.goalPct}
          locked={info.locked}
        />
      </div>
      {p.goalMinor && (
        <p className="mt-2 text-center text-sm text-muted">
          {info.goalPct !== undefined && `${formatAmount(String(Math.floor(info.goalPct)))}٪ از `}
          هدف {formatAmount(p.goalMinor)} ریال
        </p>
      )}

      <div className="stagger mt-5 flex gap-2.5">
        <ActionTile label="واریز" icon={Ic.Plus} disabled={SOON} />
        <ActionTile
          label="برداشت"
          icon={Ic.Up}
          disabled={p.lockedUntil ? `قفل تا ${formatJalali(p.lockedUntil)}` : SOON}
        />
        {lock && (
          <ActionTile
            tone="soft"
            label={lockLabel}
            icon={Ic.Lock}
            disabled={lockRefusal ?? undefined}
            onClick={() => setLocking(!locking)}
          />
        )}
      </div>
      <p className="mt-2 text-center text-[13px] text-muted">
        {p.lockedUntil && `برداشت تا ${formatJalali(p.lockedUntil)} بسته است. `}
        واریز و برداشت جیب‌ها به‌زودی فعال می‌شود.
      </p>
      {lockRefusal && (
        <p className="mt-1 text-center text-[13px] text-muted">
          {lockRefusal}{" "}
          {lock?.reason?.code === "KYC_REQUIRED" && (
            <LinkButton variant="ghost" href="/verify">
              احراز هویت
            </LinkButton>
          )}
        </p>
      )}
      {lock?.allowed && locking && <LockPanel pocket={p} onDone={() => setLocking(false)} />}
      {site && (
        <a
          href={site.href}
          target="_blank"
          rel="noreferrer"
          className="press mt-3 flex min-h-12 items-center justify-center gap-2 rounded-full border-2 border-lapis font-bold text-lapis"
        >
          ورود به سایت {site.name}
          <Ic.Back width={16} height={16} className="rotate-180" />
        </a>
      )}

      <section className="mt-7">
        <h2 className="mb-1 text-lg font-extrabold">موجودی</h2>
        {mine.length === 0 ? (
          <Empty title="این جیب خالی است." />
        ) : (
          <ul className="stagger">
            {mine.map((h) => (
              <HoldingRow key={h.id} h={h} asset={assets.find((a) => a.id === h.assetId)} />
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6">
        <h2 className="mb-1 text-lg font-extrabold">گردش</h2>
        <TransactionList filter={{ pocketId: p.id }} empty="هنوز تراکنشی ندارد." />
      </section>
    </>
  );
}

export function PocketDetail({ id }: { id: string }) {
  const pockets = usePockets();
  const wallet = useWallet();
  const assets = useAssets();
  return (
    <Page>
      <Loaded queries={{ pockets, wallet, assets }}>
        {(data) => {
          const p = data.pockets.find((x) => x.id === id);
          return p ? (
            <View p={p} holdings={data.wallet.holdings} assets={data.assets} />
          ) : (
            <Empty
              title="این جیب پیدا نشد."
              action={<LinkButton href="/pockets">همه‌ی جیب‌ها</LinkButton>}
            />
          );
        }}
      </Loaded>
    </Page>
  );
}
