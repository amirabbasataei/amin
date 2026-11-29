"use client";
import { Page, Pill } from "@/components/ui";
import { AccountLinks } from "@/features/shell/AccountLinks";
import { LIMITS } from "@/lib/seed";
import { useWallet } from "@/lib/store";

export default function Profile() {
  const { state } = useWallet();
  return (
    <Page>
      <h1 className="text-[28px] font-extrabold">{state.userName}</h1>
      <p className="mb-6 mt-1">
        <Pill>سطح {LIMITS[state.kyc].label}</Pill>
      </p>
      <AccountLinks surface="profile" roomy signOutTone="muted" />
    </Page>
  );
}
