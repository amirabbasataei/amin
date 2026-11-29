"use client";
import Link from "next/link";
import { useState, type ComponentType } from "react";
import AssetCard, { assetGroups } from "@/components/AssetCard";
import Deck from "@/components/Deck";
import PocketCard, { CardFace } from "@/components/PocketCard";
import { Banner, LinkBtn, TxRow, useCountUp } from "@/components/ui";
import * as Ic from "@/components/Icons";
import { isReadOnly, totals, useWallet } from "@/lib/store";
import { fa, rial } from "@/lib/format";

type IconT = ComponentType<React.SVGProps<SVGSVGElement>>;
const Round = ({
  label,
  icon: I,
  primary,
  href,
}: {
  label: string;
  icon: IconT;
  primary?: boolean;
  href: string;
}) => (
  <Link href={href} className="press flex flex-col items-center gap-1">
    <span
      className={`grid size-12 place-items-center rounded-full md:size-13 ${primary ? "bg-white text-lapis" : "bg-white/18 text-white"}`}
    >
      <I width={22} height={22} />
    </span>
    <span className="text-[13px] font-semibold">{label}</span>
  </Link>
);

export default function Home() {
  const { state } = useWallet();
  const [hide, setHide] = useState(false);
  const t = totals(state.holdings);
  const shown = useCountUp(t.total);
  const claimable = state.holdings
    .filter((h) => h.state === "claimable" && h.assetId === "rial")
    .reduce((a, h) => a + h.amount, 0);
  const ro = isReadOnly(state.migration);
  const down = state.scenario.amianDown || state.scenario.qatrehDown;
  const groups = assetGroups(state);
  const pockets = state.pockets.filter((p) => p.id !== "main");
  const dots = "••••••";

  return (
    <main>
      <section className="on-dark bg-lapis pb-4 pt-0 text-white md:rounded-b-[40px] md:pb-6">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5">
          <div>
            <p className="flex items-center gap-1.5 text-sm text-white/80">
              مجموع همه‌ی دارایی‌ها و جیب‌ها
              <button
                aria-label={hide ? "نمایش موجودی" : "پنهان کردن موجودی"}
                onClick={() => setHide(!hide)}
                className="press grid size-7 place-items-center rounded-full"
              >
                <span key={String(hide)} className="pop block">
                  {hide ? <Ic.EyeOff width={16} height={16} /> : <Ic.Eye width={16} height={16} />}
                </span>
              </button>
            </p>
            <p className="text-[clamp(32px,9vw,46px)] font-black leading-tight">
              {hide ? dots : fa(shown)}{" "}
              <span className="text-base font-medium text-white/75">ریال</span>
            </p>
            <p className="text-[12.5px] text-white/70">
              دلار، طلا، رمزارز و صندوق‌ها به نرخ روز ریالی شده‌اند
            </p>
          </div>
          <div className="stagger flex gap-6 max-md:w-full max-md:justify-center">
            <Round href="/topup" label="شارژ" icon={Ic.Plus} primary />
            <Round href="/withdraw" label="برداشت" icon={Ic.Up} />
            <Round href="/scan" label="پرداخت" icon={Ic.Qr} />
            <Round href="/convert" label="تبدیل" icon={Ic.Convert} />
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-4xl px-5 pt-4">
        {ro && (
          <Banner
            action={
              <LinkBtn variant="ghost" href="/migration">
                مشاهده
              </LinkBtn>
            }
          >
            حساب قبلی شما در حال انتقال است.
          </Banner>
        )}
        {down && <Banner tone="warn">یک بخش موقتاً در دسترس نیست؛ موجودی شما امن است.</Banner>}
        {state.scenario.frozen && <Banner tone="bad">بخشی از موجودی موقتاً مسدود است.</Banner>}

        <div className="mx-auto max-w-3xl space-y-2">
          <Deck title="دارایی‌ها" all="/assets" width={360} mobileWidth={290}>
            {groups.map((g) => (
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
            {pockets.map((p) =>
              hide ? (
                <CardFace key={p.id} md name={p.name} value={dots} color={p.color} icon={p.icon} />
              ) : (
                <PocketCard key={p.id} p={p} md />
              ),
            )}
          </Deck>
        </div>

        {claimable > 0 && !ro && (
          <div className="sheet-in mx-auto mt-4 flex max-w-3xl items-center justify-between gap-3 rounded-3xl border border-line p-3 ps-5">
            <p className="text-sm">
              <b>{rial(claimable)}</b> سود شما آماده است
            </p>
            <span className="flex shrink-0 gap-1.5">
              <Link
                href="/pockets#settings"
                className="press rounded-full bg-lapis-soft px-4 py-2 text-sm font-bold text-lapis-deep"
              >
                تقسیم
              </Link>
              <Link
                href="/withdraw?from=claimable"
                className="press rounded-full bg-lapis px-5 py-2 text-sm font-bold text-white"
              >
                دریافت
              </Link>
            </span>
          </div>
        )}

        <section className="mx-auto mb-4 mt-6 max-w-3xl">
          <div className="mb-1 flex items-baseline justify-between">
            <h2 className="text-lg font-extrabold">آخرین کارها</h2>
            <Link href="/activity" className="text-sm font-semibold text-lapis">
              مشاهده‌ی همه
            </Link>
          </div>
          <div className="stagger">
            {state.txs.slice(0, 3).map((x) => (
              <TxRow key={x.id} t={x} />
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
