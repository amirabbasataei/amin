"use client";
import Link from "next/link";
import { useId, type ComponentType, type CSSProperties } from "react";
import {
  Banknotes,
  Bond3D,
  Calendar3D,
  CoinStack,
  GoldBars,
  Heart3D,
  KarimanMark3D,
  Shield3D,
  TokenGem,
  Umbrella3D,
} from "./Art3D";
import * as Ic from "./Icons";
import { POCKET_COLORS, date, fa } from "@/lib/format";
import { valueOf, useWallet } from "@/lib/store";
import type { Pocket } from "@/lib/types";

function KarimanIcon(p: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" width={20} height={20} aria-hidden {...p}>
      <mask id="km-ic">
        <rect width="64" height="64" fill="#fff" />
        <circle cx="32" cy="32" r="10" fill="#000" />
      </mask>
      <g fill="currentColor" mask="url(#km-ic)">
        <rect x="15" y="15" width="34" height="34" rx="3" />
        <rect x="15" y="15" width="34" height="34" rx="3" transform="rotate(45 32 32)" />
      </g>
      <circle cx="32" cy="32" r="5.5" fill="#f59e0b" />
    </svg>
  );
}

export const POCKET_ICONS: Record<string, ComponentType<React.SVGProps<SVGSVGElement>>> = {
  kariman: KarimanIcon,
  bond: Ic.Bond,
  shield: Ic.Shield,
  calendar: Ic.Calendar,
  umbrella: Ic.Umbrella,
  cash: Ic.Cash,
  trend: Ic.Trend,
  heart: Ic.Heart,
  gold: Ic.Gold,
  house: Ic.Home,
  plane: Ic.Plane,
  gift: Ic.Gift,
  car: Ic.Car,
};

function Peek({ icon, size }: { icon: string; size: number }) {
  if (icon === "gold") return <GoldBars size={size} />;
  if (icon === "trend") return <TokenGem size={size} />;
  if (icon === "bond") return <Bond3D size={size} />;
  if (icon === "shield") return <Shield3D size={size} />;
  if (icon === "calendar") return <Calendar3D size={size} />;
  if (icon === "umbrella") return <Umbrella3D size={size} />;
  if (icon === "kariman") return <KarimanMark3D size={size} />;
  if (icon === "heart") return <Heart3D size={size} />;
  if (icon === "cash") return <Banknotes size={size} />;
  return <CoinStack size={size} symbol="ا" />;
}

const OPEN = "M0 42 C55 42 88 68 150 68 C212 68 245 42 300 42";

export function CardFace({
  name,
  value,
  note,
  color,
  icon,
  goalPct,
  big = false,
  md = false,
  locked = false,
}: {
  name: string;
  value: string;
  note?: string;
  color: string;
  icon: string;
  goalPct?: number;
  big?: boolean;
  md?: boolean;
  locked?: boolean;
}) {
  const L = big || md;
  const c = POCKET_COLORS[color] ?? POCKET_COLORS.lapis;
  const I = POCKET_ICONS[icon] ?? Ic.Gift;
  const id = useId().replace(/:/g, "");
  return (
    <div
      className="pocket relative w-full"
      style={{ aspectRatio: "300 / 140", "--shadow": c.from } as CSSProperties}
    >
      <svg
        className="absolute inset-0 h-full w-full overflow-visible"
        viewBox="0 0 300 140"
        aria-hidden
      >
        <defs>
          <linearGradient id={`f${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor={c.to} />
            <stop offset="1" stopColor={c.from} />
          </linearGradient>
          <linearGradient id={`h${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#fff" stopOpacity=".2" />
            <stop offset=".5" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M14 10h272a14 14 0 0 1 14 14v98H0V24a14 14 0 0 1 14-14z" fill={c.from} />
        <path
          d="M14 10h272a14 14 0 0 1 14 14v30H0V24a14 14 0 0 1 14-14z"
          fill="#000"
          opacity=".28"
        />
        <foreignObject x="85" y="-12" width="130" height="104">
          <div className="peek flex justify-center">
            <Peek icon={icon} size={124} />
          </div>
        </foreignObject>
        <path d={`${OPEN} V122 Q300 140 282 140 H18 Q0 140 0 122 Z`} fill={`url(#f${id})`} />
        <path d={`${OPEN} V122 Q300 140 282 140 H18 Q0 140 0 122 Z`} fill={`url(#h${id})`} />
        <path d={OPEN} fill="none" stroke="#fff" strokeOpacity=".4" strokeWidth="1.5" />
        <path
          d="M0 51 C55 51 88 77 150 77 C212 77 245 51 300 51"
          fill="none"
          stroke="#fff"
          strokeOpacity=".55"
          strokeWidth="1.2"
          strokeDasharray="5 4"
        />
        <path
          d="M9 58 V122 Q9 131 18 131 H282 Q291 131 291 122 V58"
          fill="none"
          stroke="#fff"
          strokeOpacity=".4"
          strokeWidth="1.2"
          strokeDasharray="5 4"
        />
        <circle cx="14" cy="47" r="4" fill="#f4d58a" />
        <circle cx="286" cy="47" r="4" fill="#f4d58a" />
      </svg>
      <div className="absolute inset-x-[6%] bottom-[9%] text-white">
        <div className="flex items-center gap-1.5">
          <I width={L ? 19 : 15} height={L ? 19 : 15} className="shrink-0" />
          <span
            className={`truncate font-bold ${big ? "text-lg" : md ? "text-[15px]" : "text-[13px]"}`}
          >
            {name}
          </span>
          {locked && (
            <Ic.Lock className="pop shrink-0" width={big ? 18 : 13} height={big ? 18 : 13} />
          )}
          {note && (
            <span
              className={`ms-auto truncate text-white/80 ${L ? "text-[12.5px]" : "text-[10.5px]"}`}
            >
              {note}
            </span>
          )}
        </div>
        <p
          className={`truncate font-black leading-tight ${big ? "text-[32px]" : md ? "text-[24px]" : "text-[18px]"}`}
        >
          {value}{" "}
          <span className={`font-medium text-white/80 ${L ? "text-[13px]" : "text-[11px]"}`}>
            ریال
          </span>
        </p>
        {goalPct !== undefined && (
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/25">
            <div
              className="bar-anim h-full rounded-full bg-white"
              style={{ width: `${Math.min(100, goalPct)}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export function pocketInfo(p: Pocket, holdings: ReturnType<typeof useWallet>["state"]["holdings"]) {
  const locked = !!p.lockedUntil && new Date(p.lockedUntil).getTime() > Date.now();
  const hs = holdings.filter((h) => h.pocketId === p.id);
  const v = hs.reduce((a, h) => a + valueOf(h), 0);
  const note = locked
    ? `قفل تا ${date(p.lockedUntil!)}`
    : p.id === "qatreh"
      ? "جزو موجودی حساب نمی‌شود"
      : hs.some((h) => h.state === "locked")
        ? "بخشی از آن قفل است"
        : hs.some((h) => h.state === "blocked")
          ? "بخشی از آن مسدود است"
          : hs.length
            ? "آزاد"
            : "خالی";
  return { v, note, locked, goalPct: !locked && p.goalRial ? (v / p.goalRial) * 100 : undefined };
}

export default function PocketCard({
  p,
  className = "",
  md = false,
}: {
  p: Pocket;
  className?: string;
  md?: boolean;
}) {
  const { state } = useWallet();
  const { v, note, goalPct, locked } = pocketInfo(p, state.holdings);
  return (
    <Link href={`/pockets/${p.id}`} className={`block ${className}`} aria-label={p.name}>
      <CardFace
        name={p.name}
        value={fa(v)}
        note={note}
        color={p.color}
        icon={p.icon}
        goalPct={goalPct}
        locked={locked}
        md={md}
      />
    </Link>
  );
}
