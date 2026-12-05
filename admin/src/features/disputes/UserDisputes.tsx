"use client";
import { useState } from "react";
import { Banner, Button } from "@/components/ui";
import { t } from "@/copy/fa";
import { can, useMe } from "@/features/auth/hooks";
import type { UserDetail } from "@/lib/api/types";
import { DisputesTable } from "./DisputesTable";
import { OpenDisputeDialog } from "./OpenDisputeDialog";

/** The «پرونده‌ها» tab of a customer. */
export function UserDisputes({ user }: { user: UserDetail }) {
  const me = useMe();
  const [opening, setOpening] = useState(false);
  if (user.disputes === null) return <Banner tone="warn">{t.forbidden}</Banner>;
  return (
    <div className="flex flex-col gap-3">
      {can(me.data, "disputes.manage") ? (
        <div>
          <Button onClick={() => setOpening(true)}>{t.disputes.open.action}</Button>
        </div>
      ) : null}
      <DisputesTable caption={t.userView.tabs.disputes} rows={user.disputes} showCustomer={false} />
      <OpenDisputeDialog
        userId={user.profile.id}
        open={opening}
        onClose={() => setOpening(false)}
      />
    </div>
  );
}
