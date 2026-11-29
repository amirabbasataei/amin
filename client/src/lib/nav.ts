import type { ComponentType, SVGProps } from "react";
import * as Ic from "@/components/Icons";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

/** Primary navigation (top bar on desktop, bottom bar on mobile). */
export const MAIN_TABS: { href: string; label: string; icon: Icon }[] = [
  { href: "/home", label: "خانه", icon: Ic.Home },
  { href: "/activity", label: "گردش حساب", icon: Ic.List },
];
export const mainTabIndex = (path: string) =>
  path === "/home" ? 0 : path.startsWith("/activity") ? 1 : -1;

export type AccountSurface = "menu" | "profile";

/**
 * Account links. `on` says where each one appears: the header/sheet menu and the profile page
 * deliberately differ today (the menu has the automation rules, the profile has the pockets list).
 */
const ACCOUNT_NAV: { href: string; label: string; icon: Icon; on: AccountSurface[] }[] = [
  { href: "/gift", label: "کارت هدیه", icon: Ic.Gift, on: ["menu", "profile"] },
  { href: "/pockets#settings", label: "قواعد خودکار جیب‌ها", icon: Ic.Repeat, on: ["menu"] },
  { href: "/verify", label: "احراز هویت", icon: Ic.Shield, on: ["menu", "profile"] },
  { href: "/settings", label: "حساب‌های بانکی و تنظیمات", icon: Ic.Gear, on: ["menu", "profile"] },
  { href: "/pockets", label: "جیب‌ها", icon: Ic.Pockets, on: ["profile"] },
  { href: "/org", label: "حساب سازمانی", icon: Ic.Org, on: ["menu", "profile"] },
  { href: "/migration", label: "انتقال حساب قبلی", icon: Ic.Convert, on: ["menu", "profile"] },
];

export const accountNav = (surface: AccountSurface) =>
  ACCOUNT_NAV.filter((i) => i.on.includes(surface));
