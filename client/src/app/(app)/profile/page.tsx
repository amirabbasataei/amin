"use client";
import { Page, Pill } from "@/components/ui";
import { kycBadge } from "@/features/kyc/levels";
import { AccountLinks } from "@/features/shell/AccountLinks";
import { displayName, useSession } from "@/features/shell/session";

export default function Profile() {
  const { me } = useSession();
  return (
    <Page>
      <h1 className="text-[28px] font-extrabold">{displayName(me)}</h1>
      <p className="mb-6 mt-1">
        <Pill>{kycBadge(me.kycLevel)}</Pill>
      </p>
      <AccountLinks surface="profile" roomy signOutTone="muted" />
    </Page>
  );
}
