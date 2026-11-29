import type { ComponentType, SVGProps } from "react";
import * as Ic from "@/components/Icons";
import type { Tx } from "@/lib/types";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

/** One place for how each transaction type looks: icon, colour token and Persian label. */
export const TX_META: Record<Tx["type"], { icon: Icon; color: string; label: string }> = {
  topup: { icon: Ic.Plus, color: "var(--color-lapis)", label: "شارژ" },
  withdraw: { icon: Ic.Up, color: "var(--color-lapis-deep)", label: "برداشت" },
  invest: { icon: Ic.Trend, color: "var(--color-tx-invest)", label: "سرمایه‌گذاری" },
  donate: { icon: Ic.Heart, color: "var(--color-tx-donate)", label: "کمک" },
  waqf: { icon: Ic.Heart, color: "var(--color-tx-donate)", label: "وقف" },
  profit: { icon: Ic.Coin, color: "var(--color-tx-profit)", label: "سود" },
  move: { icon: Ic.Swap, color: "var(--color-tx-move)", label: "جابه‌جایی" },
  convert: { icon: Ic.Convert, color: "var(--color-tx-move)", label: "تبدیل" },
  gold_buy: { icon: Ic.Gold, color: "var(--color-tx-gold)", label: "خرید" },
  gold_sell: { icon: Ic.Gold, color: "var(--color-tx-gold)", label: "فروش" },
  migration: { icon: Ic.Convert, color: "var(--color-lapis-deep)", label: "انتقال" },
  refund: { icon: Ic.Down, color: "var(--color-tx-profit)", label: "بازگشت" },
  qr: { icon: Ic.Qr, color: "var(--color-lapis)", label: "پرداخت" },
  gift: { icon: Ic.Gift, color: "var(--color-tx-donate)", label: "هدیه" },
};
