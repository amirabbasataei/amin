"use client";
import { Page, PageHead } from "@/components/ui";
import { AssetCard } from "@/features/assets/AssetCard";
import { assetGroups } from "@/features/assets/groups";
import { Loaded } from "@/features/errors/QueryState";
import { useAssets, usePockets, useWallet } from "@/features/wallet/hooks";

export default function Assets() {
  const wallet = useWallet();
  const assets = useAssets();
  const pockets = usePockets();
  return (
    <Page wide>
      <PageHead title="دارایی‌ها" back="/home" />
      <Loaded queries={{ wallet, assets, pockets }}>
        {(data) => (
          <ul className="stagger grid gap-5 sm:grid-cols-2">
            {assetGroups(
              data.wallet.holdings,
              data.assets,
              data.pockets.find((p) => p.code === "main")?.id,
            ).map((g) => (
              <li key={g.key}>
                <AssetCard g={g} />
              </li>
            ))}
          </ul>
        )}
      </Loaded>
    </Page>
  );
}
