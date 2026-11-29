"use client";
import Link from "next/link";
import { useState, type ComponentType } from "react";
import DemoPanel from "@/components/DemoPanel";
import * as Ic from "@/components/Icons";
import { Page, Pill } from "@/components/ui";
import { useWallet } from "@/lib/store";
import { LIMITS } from "@/lib/seed";

const items: { href: string; label: string; icon: ComponentType<React.SVGProps<SVGSVGElement>> }[] =
  [
    { href: "/gift", label: "کارت هدیه", icon: Ic.Gift },
    { href: "/verify", label: "احراز هویت", icon: Ic.Shield },
    { href: "/settings", label: "حساب‌های بانکی و تنظیمات", icon: Ic.Gear },
    { href: "/pockets", label: "جیب‌ها", icon: Ic.Pockets },
    { href: "/org", label: "حساب سازمانی", icon: Ic.Org },
    { href: "/migration", label: "انتقال حساب قبلی", icon: Ic.Convert },
    { href: "/admin", label: "پنل تیم‌های داخلی", icon: Ic.Team },
  ];

export default function Profile() {
  const { state, signOut } = useWallet();
  const [demo, setDemo] = useState(false);
  return (
    <Page>
      <h1 className="text-[28px] font-extrabold">{state.userName}</h1>
      <p className="mb-6 mt-1">
        <Pill>سطح {LIMITS[state.kyc].label}</Pill>
      </p>
      <ul className="stagger">
        {items.map((i) => (
          <li key={i.href}>
            <Link
              href={i.href}
              className="press flex items-center gap-3 rounded-2xl px-2 py-3.5 hover:bg-sheet"
            >
              <i.icon className="text-lapis" />
              <span className="font-medium">{i.label}</span>
            </Link>
          </li>
        ))}
        <li>
          <button
            onClick={() => setDemo(true)}
            className="press flex w-full items-center gap-3 rounded-2xl px-2 py-3.5 text-start text-muted hover:bg-sheet"
          >
            <Ic.Flask />
            سناریوهای نمایشی
          </button>
        </li>
        <li>
          <button
            onClick={signOut}
            className="press flex w-full items-center gap-3 rounded-2xl px-2 py-3.5 text-start text-muted hover:bg-sheet"
          >
            <Ic.Close />
            خروج از حساب
          </button>
        </li>
      </ul>
      {demo && <DemoPanel onClose={() => setDemo(false)} />}
    </Page>
  );
}
