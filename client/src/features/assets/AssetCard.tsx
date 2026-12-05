"use client";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Banknotes, Chip, CoinStack, CryptoCoins, GoldBars } from "@/components/Art3D";
import { formatAmount } from "@/lib/format";
import type { Group } from "./groups";

export { ASSET_GROUPS, type AssetKey, type Group } from "./groups";

const token = (name: string) => `var(--color-asset-${name})`;

export const ASSET_STYLE: Record<
  string,
  { from: string; to: string; art: (size: number) => ReactNode }
> = {
  rial: { from: token("rial-from"), to: token("rial-to"), art: (x) => <CoinStack size={x} /> },
  usd: { from: token("usd-from"), to: token("usd-to"), art: (x) => <Banknotes size={x} /> },
  gold: { from: token("gold-from"), to: token("gold-to"), art: (x) => <GoldBars size={x} /> },
  crypto: {
    from: token("crypto-from"),
    to: token("crypto-to"),
    art: (x) => <CryptoCoins size={x} />,
  },
};

export function AssetCard({
  g,
  hide = false,
  big = false,
  link = true,
}: {
  g: Group;
  hide?: boolean;
  big?: boolean;
  link?: boolean;
}) {
  const st = ASSET_STYLE[g.key];
  const tilt = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--ry", `${((e.clientX - r.left) / r.width - 0.5) * 14}deg`);
    e.currentTarget.style.setProperty("--rx", `${((e.clientY - r.top) / r.height - 0.5) * -14}deg`);
  };
  const reset = (e: React.PointerEvent<HTMLElement>) => {
    e.currentTarget.style.setProperty("--ry", "0deg");
    e.currentTarget.style.setProperty("--rx", "0deg");
  };
  const body = (
    <>
      <span className="relative flex items-center gap-2">
        <Chip />
        <span className={`truncate font-bold ${big ? "text-xl" : "text-[17px]"}`}>{g.label}</span>
      </span>
      <span className="acard-art" aria-hidden>
        {st.art(big ? 150 : 118)}
      </span>
      <span className="relative">
        <span className={`block font-black leading-tight ${big ? "text-[34px]" : "text-[25px]"}`}>
          {hide ? "••••" : g.amountMinor === null ? "—" : formatAmount(g.amountMinor, g.decimals)}
        </span>
        <span className="block text-[13px] text-white/80">
          {g.amountMinor === null ? "هنوز قیمت ندارد" : g.unit}
        </span>
      </span>
    </>
  );
  const style = {
    background: `linear-gradient(135deg, ${st.to}, ${st.from})`,
    "--shadow": st.from,
  } as CSSProperties;
  const cls = `acard ${big ? "acard-big" : ""}`;
  return link ? (
    <Link
      href={`/assets/${g.key}`}
      draggable={false}
      onPointerMove={tilt}
      onPointerLeave={reset}
      className={cls}
      style={style}
    >
      {body}
    </Link>
  ) : (
    <div onPointerMove={tilt} onPointerLeave={reset} className={cls} style={style}>
      {body}
    </div>
  );
}
