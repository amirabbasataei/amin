"use client";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import * as Ic from "@/components/Icons";
import Logo from "@/components/Logo";
import { Banner, Drawer } from "@/components/ui";
import { useLogout, useMe } from "@/features/auth/hooks";
import { ErrorState } from "@/features/errors/QueryState";
import { problemText } from "@/features/errors/problem-text";
import { api } from "@/lib/api/client";
import { isSessionLost } from "@/lib/api/problem";
import { MAIN_TABS, mainTabIndex } from "@/lib/nav";
import { DemoStoreProvider } from "@/lib/store";
import AccountMenu, { Avatar, MenuList } from "./AccountMenu";
import { isSampleDataPath } from "./sample-data";
import { displayName, SessionContext } from "./session";
import { Splash } from "./Splash";

/**
 * Chrome for every signed-in page: top bar, mobile bottom tabs and the account sheet. Who is signed in comes
 * from `GET /me`; a 401 (here or on any later call) sends the customer to /login. This is only what to show:
 * the API enforces access.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  // Once the session is meant to be gone, stop asking who this is: the cleared cache would otherwise refetch,
  // get a 401 and send someone who signed out on purpose to /login.
  const [leaving, setLeaving] = useState(false);
  const me = useMe({ enabled: !leaving });
  const logout = useLogout();
  // The sheet closes by itself when the route changes: it is "open for" the path it was opened on.
  const [sheetPath, setSheetPath] = useState<string | null>(null);
  const sheet = sheetPath === path;

  useEffect(() => {
    api.setSessionLostHandler(() => {
      setLeaving(true);
      queryClient.clear();
      router.replace("/login");
    });
    return () => api.setSessionLostHandler(null);
  }, [queryClient, router]);

  // The same, for a refusal that was already in the cache when this shell appeared.
  const refused = !me.data && !me.isFetching && isSessionLost(me.error);
  useEffect(() => {
    if (refused) router.replace("/login");
  }, [refused, router]);

  if (leaving) return <Splash />;
  if (!me.data) {
    if (me.error && !me.isFetching && !isSessionLost(me.error)) {
      return (
        <div className="mx-auto grid min-h-dvh max-w-md place-items-center px-5">
          <ErrorState error={me.error} onRetry={() => void me.refetch()} />
        </div>
      );
    }
    return <Splash />;
  }

  const idx = mainTabIndex(path);
  const blue = path === "/home";
  const session = {
    me: me.data,
    signingOut: logout.isPending,
    signOut: () => {
      if (logout.isPending) return;
      logout.mutate(undefined, {
        onSuccess: () => {
          setLeaving(true);
          queryClient.clear();
          router.replace("/");
        },
      });
    },
  };

  return (
    <SessionContext value={session}>
      {/* Keyed by the customer: another sign-in never sees what the temporary screens held. */}
      <DemoStoreProvider key={me.data.id}>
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
                  aria-label="اعلان‌ها"
                  className={`press relative grid size-11 place-items-center rounded-full ${blue ? "hover:bg-white/15" : "hover:bg-lapis-soft"}`}
                >
                  <Ic.Bell />
                </Link>
                <AccountMenu onBlue={blue} />
              </div>
            </div>
          </header>
          {logout.isError && (
            <div role="alert" className="mx-auto max-w-4xl px-5 pt-3">
              <Banner tone="bad">خروج انجام نشد. {problemText(logout.error)}</Banner>
            </div>
          )}
          {isSampleDataPath(path) && (
            <div className="mx-auto max-w-md px-5 pt-3">
              <Banner tone="warn">
                این صفحه هنوز به حساب شما وصل نیست: موجودی‌ها و عددها نمونه‌اند و هیچ پولی جابه‌جا
                نمی‌شود.
              </Banner>
            </div>
          )}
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
              <Avatar name={displayName(me.data)} named={!!me.data.fullName} size={24} />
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
      </DemoStoreProvider>
    </SessionContext>
  );
}
