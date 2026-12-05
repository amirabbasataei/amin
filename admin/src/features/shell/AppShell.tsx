"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Spinner } from "@/components/ui";
import { t } from "@/copy/fa";
import { can, useLogout, useMe } from "@/features/auth/hooks";
import { QueryErrorState } from "@/features/errors/QueryErrorState";
import { UserSearchProvider } from "@/features/users/search-context";
import { api } from "@/lib/api/client";
import { cx } from "@/lib/cx";
import { isActive, visibleNav } from "@/lib/nav";
import { roleName } from "@/copy/fa";
import { EnvBanner } from "./EnvBanner";
import { GlobalSearch } from "./GlobalSearch";

/**
 * The frame of every signed-in screen: environment banner, sidebar (limited to what the role may open), top
 * bar and the main region. Access is decided by the API (`GET /admin/me` answers 401 without a verified
 * session); this only decides what to show. A member whose password is still the one-time one is kept on
 * `/me` until it is changed (the API refuses everything else with PASSWORD_CHANGE_REQUIRED anyway).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  // Once the member chose to sign out, the session is meant to be gone: stop asking who they are (the
  // cleared cache would otherwise refetch, get a 401 and send them to the "session ended" login).
  const [leaving, setLeaving] = useState(false);
  const me = useMe(!leaving);
  const logout = useLogout();

  // A 401 that means "no session" sends the member to sign in, with whatever was cached dropped.
  useEffect(() => {
    api.setSessionLostHandler((error) => {
      qc.clear();
      router.replace(error.code === "TOTP_REQUIRED" ? "/login/totp" : "/login?ended=1");
    });
    return () => api.setSessionLostHandler(null);
  }, [qc, router]);

  const mustChange = me.data?.mustChangePassword === true;
  useEffect(() => {
    if (mustChange && pathname !== "/me") router.replace("/me");
  }, [mustChange, pathname, router]);

  if (me.isPending || leaving) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Spinner label={t.loading} />
      </div>
    );
  }
  if (me.isError) {
    // A lost session is already redirecting; anything else (network, server) is shown with a retry.
    return (
      <div className="grid min-h-dvh place-items-center px-4">
        <QueryErrorState error={me.error} onRetry={() => me.refetch()} />
      </div>
    );
  }

  const staff = me.data;
  const nav = mustChange
    ? visibleNav([]).filter((i) => i.href === "/me")
    : visibleNav(staff.permissions);

  const signOut = () => {
    setLeaving(true);
    logout.mutate(undefined, { onSettled: () => router.replace("/login") });
  };

  return (
    <UserSearchProvider>
      <div className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-paper focus:px-3 focus:py-2"
        >
          {t.skipToContent}
        </a>
        <EnvBanner />
        <div className="flex flex-1">
          <aside className="w-56 shrink-0 border-e border-line bg-sheet">
            <div className="px-4 py-4 text-base font-extrabold text-lapis-deep">{t.appName}</div>
            <nav aria-label={t.nav.label} className="flex flex-col gap-1 px-2">
              {nav.map((item) => {
                const active = isActive(item, pathname);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cx(
                      "rounded-md px-3 py-2 font-semibold",
                      active ? "bg-lapis text-white" : "text-ink hover:bg-lapis-soft",
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </aside>
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="flex items-center justify-between gap-3 border-b border-line px-6 py-2">
              <div>
                <span className="font-bold text-ink">{staff.fullName}</span>
                <span className="ms-2 text-muted">{roleName(staff.roleId)}</span>
              </div>
              {mustChange ? null : (
                <GlobalSearch
                  users={can(staff, "users.read")}
                  transactions={can(staff, "tx.read")}
                />
              )}
              <Button variant="secondary" onClick={signOut} loading={logout.isPending}>
                {t.nav.logout}
              </Button>
            </header>
            <main id="main" tabIndex={-1} className="flex-1 px-6 py-5">
              {children}
            </main>
          </div>
        </div>
      </div>
    </UserSearchProvider>
  );
}
