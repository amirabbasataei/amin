"use client";
import { useEffect, useRef, useState } from "react";
import * as Ic from "@/components/Icons";
import { Pill } from "@/components/ui";
import { kycBadge } from "@/features/kyc/levels";
import { AccountLinks } from "./AccountLinks";
import { displayName, useSession } from "./session";

/** The first letter of the verified name; a customer without one gets the app's letter. */
export const Avatar = ({
  name,
  named,
  size = 34,
}: {
  name: string;
  named: boolean;
  size?: number;
}) => (
  <span
    aria-hidden
    className="grid shrink-0 place-items-center rounded-full bg-firoozeh font-black text-white"
    style={{ width: size, height: size, fontSize: size * 0.45 }}
  >
    {named ? name.trim()[0] : "ا"}
  </span>
);

export function MenuList({ onPick }: { onPick: () => void }) {
  const { me } = useSession();
  return (
    <>
      <div className="mb-2 flex items-center gap-3 border-b border-line px-2 pb-3">
        <Avatar name={displayName(me)} named={!!me.fullName} size={44} />
        <div>
          <b className="block">{displayName(me)}</b>
          <Pill tone={me.kycLevel > 0 ? "info" : "warn"}>{kycBadge(me.kycLevel)}</Pill>
        </div>
      </div>
      <AccountLinks surface="menu" onPick={onPick} />
    </>
  );
}

/** دکمه‌ی حساب در سربرگ: نام کاربر و فلش نشان می‌دهد که منو باز می‌شود */
export default function AccountMenu({ onBlue }: { onBlue: boolean }) {
  const { me } = useSession();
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
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={`press flex items-center gap-2 rounded-full py-1 pe-3 ps-1 ${onBlue ? "bg-white/15 hover:bg-white/25" : "bg-lapis-soft hover:bg-line"}`}
      >
        <Avatar name={displayName(me)} named={!!me.fullName} />
        <span className="max-w-28 truncate text-sm font-bold">{displayName(me)}</span>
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
