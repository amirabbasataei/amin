"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ComponentType } from "react";
import DemoPanel from "./DemoPanel";
import * as Ic from "./Icons";
import { Pill } from "./ui";
import { useWallet } from "@/lib/store";
import { LIMITS } from "@/lib/seed";

type IconT = ComponentType<React.SVGProps<SVGSVGElement>>;
export const ACCOUNT_ITEMS: { href: string; label: string; icon: IconT }[] = [
  { href: "/gift", label: "کارت هدیه", icon: Ic.Gift },
  { href: "/pockets#settings", label: "قواعد خودکار جیب‌ها", icon: Ic.Repeat },
  { href: "/verify", label: "احراز هویت", icon: Ic.Shield },
  { href: "/settings", label: "حساب‌های بانکی و تنظیمات", icon: Ic.Gear },
  { href: "/org", label: "حساب سازمانی", icon: Ic.Org },
  { href: "/migration", label: "انتقال حساب قبلی", icon: Ic.Convert },
  { href: "/admin", label: "پنل تیم‌های داخلی", icon: Ic.Team },
];

export const Avatar = ({ name, size = 34 }: { name: string; size?: number }) => (
  <span
    className="grid shrink-0 place-items-center rounded-full bg-firoozeh font-black text-white"
    style={{ width: size, height: size, fontSize: size * 0.45 }}
  >
    {name.trim()[0]}
  </span>
);

export function MenuList({ onPick }: { onPick: () => void }) {
  const { state, signOut } = useWallet();
  const [demo, setDemo] = useState(false);
  return (
    <>
      <div className="mb-2 flex items-center gap-3 border-b border-line px-2 pb-3">
        <Avatar name={state.userName} size={44} />
        <div>
          <b className="block">{state.userName}</b>
          <Pill>سطح {LIMITS[state.kyc].label}</Pill>
        </div>
      </div>
      <ul className="stagger">
        {ACCOUNT_ITEMS.map((i) => (
          <li key={i.href}>
            <Link
              href={i.href}
              onClick={onPick}
              className="press flex items-center gap-3 rounded-2xl px-2 py-3 hover:bg-sheet"
            >
              <i.icon className="text-lapis" />
              <span className="font-medium">{i.label}</span>
            </Link>
          </li>
        ))}
        <li>
          <button
            onClick={() => setDemo(true)}
            className="press flex w-full items-center gap-3 rounded-2xl px-2 py-3 text-start text-muted hover:bg-sheet"
          >
            <Ic.Flask />
            سناریوهای نمایشی
          </button>
        </li>
        <li>
          <button
            onClick={() => {
              onPick();
              signOut();
            }}
            className="press flex w-full items-center gap-3 rounded-2xl px-2 py-3 text-start text-bad hover:bg-sheet"
          >
            <Ic.Close />
            خروج از حساب
          </button>
        </li>
      </ul>
      {demo && (
        <DemoPanel
          onClose={() => {
            setDemo(false);
            onPick();
          }}
        />
      )}
    </>
  );
}

/** دکمه‌ی حساب در سربرگ: نام کاربر و فلش نشان می‌دهد که منو باز می‌شود */
export default function AccountMenu({ onBlue }: { onBlue: boolean }) {
  const { state } = useWallet();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={`press flex items-center gap-2 rounded-full py-1 pe-3 ps-1 ${onBlue ? "bg-white/15 hover:bg-white/25" : "bg-lapis-soft hover:bg-line"}`}
      >
        <Avatar name={state.userName} />
        <span className="max-w-28 truncate text-sm font-bold">{state.userName}</span>
        <Ic.Back
          width={15}
          height={15}
          className={`transition-transform duration-300 ${open ? "rotate-90" : "-rotate-90"}`}
        />
      </button>
      {open && (
        <div
          role="menu"
          className="sheet-in absolute end-0 top-14 z-40 w-72 rounded-3xl border border-line bg-white p-3 text-ink shadow-[0_24px_48px_-16px_rgb(16_36_127/.35)]"
        >
          <MenuList onPick={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}
