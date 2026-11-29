"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import * as Ic from "@/components/Icons";
import Logo from "@/components/Logo";
import { Drawer } from "@/components/ui";
import { MAIN_TABS, mainTabIndex } from "@/lib/nav";
import { useWallet } from "@/lib/store";
import AccountMenu, { Avatar, MenuList } from "./AccountMenu";
import { Splash } from "./Splash";

/**
 * Chrome for every signed-in page: top bar, mobile bottom tabs and the account sheet. The
 * redirect to the landing page is a UX nicety only; the API enforces access.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  const { state, ready } = useWallet();
  const path = usePathname();
  const router = useRouter();
  // The sheet closes by itself when the route changes: it is "open for" the path it was opened on.
  const [sheetPath, setSheetPath] = useState<string | null>(null);
  const sheet = sheetPath === path;

  useEffect(() => {
    if (ready && !state.signedIn) router.replace("/");
  }, [ready, state.signedIn, router]);

  if (!ready) return <Splash />;
  if (!state.signedIn) return null;

  const unread = state.notices.filter((n) => !n.read).length;
  const idx = mainTabIndex(path);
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
              {MAIN_TABS.map((t, i) => (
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
        {MAIN_TABS.map((t, i) => (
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
          type="button"
          aria-haspopup="dialog"
          aria-expanded={sheet}
          onClick={() => setSheetPath(path)}
          className="relative z-[1] flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11.5px] text-muted"
        >
          <Avatar name={state.userName} size={24} />
          <span className="flex items-center">
            حساب من
            <Ic.Back width={12} height={12} className="rotate-90" />
          </span>
        </button>
      </nav>
      <Drawer open={sheet} onClose={() => setSheetPath(null)} label="حساب من">
        <MenuList onPick={() => setSheetPath(null)} />
      </Drawer>
    </div>
  );
}
