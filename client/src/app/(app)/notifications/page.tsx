"use client";
import Link from "next/link";
import { useEffect } from "react";
import { Empty, Page, PageHead } from "@/components/ui";
import { useWallet } from "@/lib/store";
import { dateTime } from "@/lib/format";
import { safeHref } from "@/lib/safe-href";

export default function Notifications() {
  const { state, markRead } = useWallet();
  useEffect(() => {
    const t = setTimeout(markRead, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Page>
      <PageHead title="اعلان‌ها" />
      {state.notices.length === 0 ? (
        <Empty title="اعلانی ندارید." />
      ) : (
        state.notices.map((n) => (
          <Link
            key={n.id}
            href={safeHref(n.href)}
            className="block border-t border-line py-3 first:border-t-0 hover:text-lapis"
          >
            <span className="flex items-center gap-2 font-semibold">
              {!n.read && <span className="size-2 rounded-full bg-bad" />}
              {n.title}
            </span>
            <span className="block text-sm text-muted">{n.body}</span>
            <span className="block text-[12.5px] text-muted">{dateTime(n.at)}</span>
          </Link>
        ))
      )}
    </Page>
  );
}
