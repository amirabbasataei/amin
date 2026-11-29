"use client";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Banknotes, Chip, CoinStack, CryptoCoins, GoldBars } from "@/components/Art3D";
import { fa } from "@/lib/format";
import { asset } from "@/lib/seed";
import { valueOf } from "@/lib/store";
import type { WalletState } from "@/lib/types";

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

export const ASSET_GROUPS = [
  { key: "rial", label: "نقد ریال", unit: "ریال", dec: 0 },
  { key: "usd", label: "دلار", unit: "دلار", dec: 2 },
  { key: "gold", label: "طلا", unit: "گرم", dec: 3 },
  { key: "crypto", label: "رمزارز", unit: "ریال ارزش کل", dec: 0 },
] as const;
export type AssetKey = (typeof ASSET_GROUPS)[number]["key"];
export type Group = {
  key: AssetKey;
  label: string;
  unit: string;
  dec: number;
  amount: number;
  rial: number;
};

/** دارایی‌ها همان موجودی کیف اصلی‌اند؛ پول داخل جیب‌ها جدا شمرده می‌شود */
export function assetGroups(state: WalletState): Group[] {
  return ASSET_GROUPS.map((g) => {
    const hs = state.holdings.filter(
      (h) => h.pocketId === "main" && asset(h.assetId).kind === g.key,
    );
    const rial = hs.reduce((a, h) => a + valueOf(h), 0);
    return { ...g, amount: g.key === "crypto" ? rial : hs.reduce((a, h) => a + h.amount, 0), rial };
  });
}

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
          {hide ? "••••" : fa(g.amount, g.dec)}
        </span>
        <span className="block text-[13px] text-white/80">{g.unit}</span>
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
