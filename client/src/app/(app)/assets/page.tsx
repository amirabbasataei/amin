"use client";
import { Page, PageHead } from "@/components/ui";
import { AssetCard, assetGroups } from "@/features/assets/AssetCard";
import { useWallet } from "@/lib/store";

export default function Assets() {
  const { state } = useWallet();
  return (
    <Page wide>
      <PageHead title="دارایی‌ها" back="/home" />
      <ul className="stagger grid gap-5 sm:grid-cols-2">
        {assetGroups(state).map((g) => (
          <li key={g.key}>
            <AssetCard g={g} />
          </li>
        ))}
      </ul>
    </Page>
  );
}
