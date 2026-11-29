"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useWallet } from "@/lib/store";
import AccountMenu, { Avatar, MenuList } from "./AccountMenu";
import Logo, { Mark } from "./Logo";
import * as Ic from "./Icons";

const tabs = [
  { href: "/home", label: "خانه", icon: Ic.Home },
  { href: "/activity", label: "گردش حساب", icon: Ic.List },
];
const tabIndex = (p: string) => (p === "/home" ? 0 : p.startsWith("/activity") ? 1 : -1);

export default function Shell({ children }: { children: ReactNode }) {
  const { state, ready } = useWallet();
  const path = usePathname();
  const router = useRouter();
  const [sheet, setSheet] = useState(false);
  const isLogin = path === "/login";
  const isLanding = path === "/";

  useEffect(() => {
    if (ready && !state.signedIn && !isLogin && !isLanding) router.replace("/");
    if (ready && state.signedIn && isLogin) router.replace("/home");
  }, [ready, state.signedIn, isLogin, isLanding, router]);
  useEffect(() => setSheet(false), [path]);

  if (isLanding) return <>{children}</>;
  if (!ready)
    return (
      <div className="grid min-h-dvh place-items-center">
        <div className="mark-in">
          <Mark size={56} spin />
        </div>
      </div>
    );
  if (isLogin) return <>{children}</>;
  if (!state.signedIn) return null;

  const unread = state.notices.filter((n) => !n.read).length;
  const idx = tabIndex(path);
  const blue = path === "/home";

  return (
    <div className="pb-24 md:pb-8">
      <header
        className={`sticky top-0 z-30 ${blue ? "on-dark bg-lapis text-white" : "bg-white/85 backdrop-blur"}`}
      >
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-3 px-5">
          <div className="flex items-center gap-6">
            <Link href="/home" className="press">
              <Logo light={blue} />
            </Link>
            <nav aria-label="اصلی" className="relative hidden grid-cols-2 p-1 md:grid">
              {idx >= 0 && (
                <span
                  aria-hidden
                  className={`absolute inset-y-1 w-1/2 rounded-full ${blue ? "bg-white/20" : "bg-lapis-soft"} transition-transform duration-500 ease-[cubic-bezier(.2,.85,.25,1)]`}
                  style={{ insetInlineStart: 0, transform: `translateX(${-idx * 100}%)` }}
                />
              )}
              {tabs.map((t, i) => (
                <Link
                  key={t.href}
                  href={t.href}
                  aria-current={idx === i ? "page" : undefined}
                  className={`relative z-[1] flex min-h-10 items-center justify-center gap-2 px-5 text-sm ${idx === i ? (blue ? "font-bold text-white" : "font-bold text-lapis-deep") : blue ? "text-white/75" : "text-muted"}`}
                >
                  <t.icon />
                  {t.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-1.5">
            <Link
              href="/notifications"
              aria-label={`اعلان‌ها، ${unread} خوانده‌نشده`}
              className={`press relative grid size-11 place-items-center rounded-full ${blue ? "hover:bg-white/15" : "hover:bg-lapis-soft"}`}
            >
              <Ic.Bell />
              {unread > 0 && (
                <span className="absolute end-2.5 top-2.5 size-2 animate-pulse rounded-full bg-firoozeh" />
              )}
            </Link>
            <AccountMenu onBlue={blue} />
          </div>
        </div>
      </header>
      {children}

      <nav
        aria-label="پایین صفحه"
        className="fixed inset-x-4 bottom-3 z-30 grid grid-cols-3 rounded-full border border-line bg-white p-1 shadow-[0_12px_28px_-10px_rgb(16_36_127/.35)] md:hidden"
      >
        {idx >= 0 && (
          <span
            aria-hidden
            className="absolute inset-y-1 w-1/3 rounded-full bg-lapis-soft transition-transform duration-500 ease-[cubic-bezier(.2,.85,.25,1)]"
            style={{ insetInlineStart: 4, transform: `translateX(${-idx * 100}%)` }}
          />
        )}
        {tabs.map((t, i) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={idx === i ? "page" : undefined}
            className={`relative z-[1] flex min-h-14 flex-col items-center justify-center text-[11.5px] ${idx === i ? "font-bold text-lapis-deep" : "text-muted"}`}
          >
            <span key={String(idx === i)} className={idx === i ? "tab-pop" : ""}>
              <t.icon />
            </span>
            {t.label}
          </Link>
        ))}
        <button
          aria-haspopup="menu"
          aria-expanded={sheet}
          onClick={() => setSheet(true)}
          className="relative z-[1] flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11.5px] text-muted"
        >
          <Avatar name={state.userName} size={24} />
          <span className="flex items-center">
            حساب من
            <Ic.Back width={12} height={12} className="rotate-90" />
          </span>
        </button>
      </nav>
      {sheet && (
        <div
          className="fixed inset-0 z-40 flex items-end bg-ink/40 md:hidden"
          onClick={() => setSheet(false)}
        >
          <div
            role="menu"
            className="sheet-in w-full rounded-t-[28px] bg-white p-4 pb-8"
            onClick={(e) => e.stopPropagation()}
          >
            <MenuList onPick={() => setSheet(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
