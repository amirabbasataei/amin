import { StatusPill } from "@/components/ui";
import { t } from "@/copy/fa";
import type { UserDetail, UserListItem } from "@/lib/api/types";

export function UserStatusPill({ status }: { status: UserListItem["status"] }) {
  const tone = status === "active" ? "good" : status === "suspended" ? "bad" : "neutral";
  return <StatusPill tone={tone}>{t.userStatus[status]}</StatusPill>;
}

/** The asset's display facts from the user view; an unknown asset shows its id and no decimals. */
export function assetOf(user: UserDetail, assetId: string) {
  return (
    user.wallet.assets.find((a) => a.id === assetId) ?? {
      id: assetId,
      name: assetId,
      unit: "",
      decimals: 0,
    }
  );
}

export const pocketName = (user: UserDetail, pocketId: string) =>
  user.wallet.pockets.find((p) => p.id === pocketId)?.name ?? t.none;
