"use client";
import { faDigits } from "@amin/fa-kit";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Banner, ButtonLink, PageHeader, Spinner, TabPanel, Tabs } from "@/components/ui";
import { t } from "@/copy/fa";
import { can, useMe } from "@/features/auth/hooks";
import { UserDisputes } from "@/features/disputes/UserDisputes";
import { QueryErrorState } from "@/features/errors/QueryErrorState";
import type { UserDetail } from "@/lib/api/types";
import { withParams } from "@/lib/params";
import { ActivityTab, SessionsTab } from "./AccessTabs";
import { UserStatusPill } from "./display";
import { useUser } from "./hooks";
import { FreezesTab, TransactionsTab, WalletTab } from "./MoneyTabs";
import { BanksTab, IdentityTab, ProfileTab } from "./ProfileTabs";

/** The tabs of section 6.4, in its order. */
const TABS = [
  "profile",
  "identity",
  "wallet",
  "transactions",
  "banks",
  "sessions",
  "disputes",
  "freezes",
  "activity",
] as const;
type Tab = (typeof TABS)[number];

const asTab = (value: string | undefined): Tab => TABS.find((x) => x === value) ?? "profile";

function Panel({ tab, user, cursor }: { tab: Tab; user: UserDetail; cursor?: string }) {
  switch (tab) {
    case "profile":
      return <ProfileTab user={user} />;
    case "identity":
      return <IdentityTab user={user} />;
    case "wallet":
      return <WalletTab user={user} />;
    case "transactions":
      return <TransactionsTab user={user} cursor={cursor} />;
    case "banks":
      return <BanksTab user={user} />;
    case "sessions":
      return <SessionsTab user={user} />;
    case "disputes":
      return <UserDisputes user={user} />;
    case "freezes":
      return <FreezesTab user={user} />;
    case "activity":
      return <ActivityTab user={user} />;
  }
}

/** One customer, all sections (User 360). The open tab is part of the address. */
export function UserPage({
  userId,
  tab,
  cursor,
}: {
  userId: string;
  tab?: string;
  cursor?: string;
}) {
  const router = useRouter();
  const me = useMe();
  const allowed = can(me.data, "users.read");
  const found = useUser(userId, allowed);
  const [fromAddress, setFromAddress] = useState(tab);
  const [current, setCurrent] = useState(() => asTab(tab));
  // The address changed under us (a pager link, back and forward): follow it.
  if (tab !== fromAddress) {
    setFromAddress(tab);
    setCurrent(asTab(tab));
  }

  if (!allowed) {
    return (
      <>
        <PageHeader title={t.userView.title} />
        <Banner tone="warn">{t.forbidden}</Banner>
      </>
    );
  }
  if (found.isPending) return <Spinner label={t.loading} />;
  if (found.isError) {
    return <QueryErrorState error={found.error} onRetry={() => found.refetch()} />;
  }
  const user = found.data;

  const choose = (next: Tab) => {
    setCurrent(next);
    router.replace(withParams(`/users/${userId}`, { tab: next === "profile" ? null : next }), {
      scroll: false,
    });
  };

  return (
    <>
      <PageHeader
        title={user.profile.nameMasked ?? faDigits(user.profile.phoneMasked)}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <bdi dir="ltr">{faDigits(user.profile.phoneMasked)}</bdi>
            <UserStatusPill status={user.profile.status} />
            <span>{t.level(user.profile.kycLevel)}</span>
          </span>
        }
        actions={<ButtonLink href="/users">{t.userView.back}</ButtonLink>}
      />
      <Tabs
        id="user"
        label={t.userView.tabsLabel}
        value={current}
        onChange={choose}
        tabs={TABS.map((id) => ({ id, label: t.userView.tabs[id] }))}
      />
      {TABS.map((id) => (
        <TabPanel key={id} id="user" tab={id} active={id === current}>
          {/* The cursor belongs to the tab that was in the address with it. */}
          <Panel tab={id} user={user} cursor={id === asTab(tab) ? cursor : undefined} />
        </TabPanel>
      ))}
    </>
  );
}
