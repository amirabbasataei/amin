"use client";
import Link from "next/link";
import { useState } from "react";
import * as Ic from "@/components/Icons";
import { ActionTile, IconButton } from "@/components/ui";
import Deck from "@/components/ui/Deck";
import { TransactionList } from "@/features/activity/TransactionList";
import { AssetCard } from "@/features/assets/AssetCard";
import { assetGroups } from "@/features/assets/groups";
import { Loaded } from "@/features/errors/QueryState";
import PocketCard, { CardFace } from "@/features/pockets/PocketCard";
import type { Asset, Pocket, Wallet } from "@/lib/api/types";
import { formatAmount } from "@/lib/format";
import { isPositive, sumMinor } from "@/lib/money";
import { useAssets, usePockets, useWallet } from "./hooks";

const DOTS = "••••••";

function Header({
  wallet,
  hide,
  onToggle,
}: {
  wallet: Wallet | undefined;
  hide: boolean;
  onToggle: () => void;
}) {
  return (
    <section className="on-dark bg-lapis pb-4 pt-0 text-white md:rounded-b-[40px] md:pb-6">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5">
        <div>
          <p className="flex items-center gap-1.5 text-sm text-white/80">
            مجموع همه‌ی دارایی‌ها و جیب‌ها
            <IconButton
              label={hide ? "نمایش موجودی" : "پنهان کردن موجودی"}
              onClick={onToggle}
              className="size-7"
            >
              <span key={String(hide)} className="pop block">
                {hide ? <Ic.EyeOff width={16} height={16} /> : <Ic.Eye width={16} height={16} />}
              </span>
            </IconButton>
          </p>
          <p className="text-[clamp(32px,9vw,46px)] font-black leading-tight">
            <span data-testid="wallet-total">
              {hide ? DOTS : wallet ? formatAmount(wallet.totals.totalMinor) : "…"}
            </span>{" "}
            <span className="text-base font-medium text-white/75">ریال</span>
          </p>
          {wallet && !wallet.totals.complete && (
            <p className="text-[12.5px] text-white/70">
              بعضی دارایی‌ها هنوز قیمت ندارند و در این عدد حساب نشده‌اند.
            </p>
          )}
        </div>
        <div className="stagger flex gap-6 max-md:w-full max-md:justify-center">
          <ActionTile variant="round" href="/topup" label="شارژ" icon={Ic.Plus} primary />
          <ActionTile variant="round" href="/withdraw" label="برداشت" icon={Ic.Up} />
          <ActionTile variant="round" href="/scan" label="پرداخت" icon={Ic.Qr} />
          <ActionTile variant="round" href="/convert" label="تبدیل" icon={Ic.Convert} />
        </div>
      </div>
    </section>
  );
}

function Decks({
  wallet,
  assets,
  pockets,
  hide,
}: {
  wallet: Wallet;
  assets: readonly Asset[];
  pockets: Pocket[];
  hide: boolean;
}) {
  const main = pockets.find((p) => p.code === "main");
  const claimable = sumMinor(
    wallet.holdings
      .filter((h) => h.state === "claimable" && h.assetId === "rial")
      .map((h) => h.amountMinor),
  );
  return (
    <>
      <div className="mx-auto max-w-3xl space-y-2">
        <Deck title="دارایی‌ها" all="/assets" width={360} mobileWidth={290}>
          {assetGroups(wallet.holdings, assets, main?.id).map((g) => (
            <AssetCard key={g.key} g={g} hide={hide} />
          ))}
        </Deck>
        <Deck
          title="جیب‌ها"
          all="/pockets"
          width={400}
          mobileWidth={320}
          action={
            <Link
              href="/pockets?new=1"
              aria-label="جیب جدید"
              className="press grid size-7 place-items-center rounded-full bg-lapis text-white"
            >
              <Ic.Plus width={15} height={15} />
            </Link>
          }
        >
          {pockets
            .filter((p) => p.code !== "main")
            .map((p) =>
              hide ? (
                <CardFace
                  key={p.id}
                  md
                  name={p.name}
                  value={DOTS}
                  color={p.color ?? "lapis"}
                  icon={p.icon ?? "gift"}
                />
              ) : (
                <PocketCard key={p.id} p={p} holdings={wallet.holdings} md />
              ),
            )}
        </Deck>
      </div>
      {isPositive(claimable) && (
        <p className="sheet-in mx-auto mt-4 max-w-3xl rounded-3xl border border-line p-3 ps-5 text-sm">
          <b>{hide ? DOTS : formatAmount(claimable)} ریال</b> سود شما آماده است
        </p>
      )}
    </>
  );
}

export function HomeScreen() {
  const wallet = useWallet();
  const assets = useAssets();
  const pockets = usePockets();
  const [hide, setHide] = useState(false);

  return (
    <main>
      <Header wallet={wallet.data} hide={hide} onToggle={() => setHide(!hide)} />
      <div className="mx-auto max-w-4xl px-5 pt-4">
        <Loaded queries={{ wallet, assets, pockets }}>
          {(data) => <Decks {...data} hide={hide} />}
        </Loaded>

        <section className="mx-auto mb-4 mt-6 max-w-3xl">
          <div className="mb-1 flex items-baseline justify-between">
            <h2 className="text-lg font-extrabold">آخرین کارها</h2>
            <Link href="/activity" className="text-sm font-semibold text-lapis">
              مشاهده‌ی همه
            </Link>
          </div>
          <TransactionList filter={{ limit: 3 }} empty="هنوز تراکنشی ندارید." more={false} />
        </section>
      </div>
    </main>
  );
}
