"use client";
import { useEffect } from "react";
import { Card, Empty, KeyValueList, LinkButton, Page, PageHead, Success } from "@/components/ui";
import { Loaded } from "@/features/errors/QueryState";
import { Blocker } from "@/features/operations/Blocker";
import { useLookup, type Lookup } from "@/features/wallet/hooks";
import { isApiError } from "@/lib/api/problem";
import type { Topup } from "@/lib/api/types";
import type { Problem } from "@/lib/problem";
import { formatAmount, formatJalali } from "@/lib/format";
import { useRefreshMoney, useTopup } from "./api";

const TITLE = "شارژ حساب";

const ENDED: Partial<Record<Topup["status"], Problem>> = {
  cancelled: { code: "PAYMENT_CANCELLED" },
  failed: { code: "PAYMENT_FAILED" },
  expired: { code: "PAYMENT_EXPIRED" },
  needs_review: { code: "PAYMENT_REVIEW" },
};

/**
 * Where the payer lands after the gateway. The address only names the top-up: whatever the gateway appended
 * is ignored, and the result shown is what `GET /topups/{id}` says, asked again while it is pending.
 */
export function TopupReturn({ id }: { id: string | null }) {
  if (!id) {
    return (
      <Page>
        <PageHead title={TITLE} />
        <Empty
          title="اگر پرداخت کرده‌اید، نتیجه‌اش را در گردش حساب ببینید."
          action={<LinkButton href="/activity">گردش حساب</LinkButton>}
        />
      </Page>
    );
  }
  return <Outcome id={id} />;
}

function Outcome({ id }: { id: string }) {
  const topup = useTopup(id);
  const lookup = useLookup();
  const refresh = useRefreshMoney();
  const paid = topup.data?.status === "succeeded";
  useEffect(() => {
    if (paid) void refresh();
  }, [paid, refresh]);
  const missing = isApiError(topup.error) && topup.error.status === 404;

  return (
    <Page>
      <PageHead title={TITLE} />
      {missing ? (
        <Empty
          title="این پرداخت پیدا نشد."
          action={<LinkButton href="/activity">گردش حساب</LinkButton>}
        />
      ) : (
        <Loaded queries={{ topup, lookup }}>
          {(data) => <Result topup={data.topup} lookup={data.lookup} />}
        </Loaded>
      )}
    </Page>
  );
}

const ltr = (text: string) => <bdi dir="ltr">{text}</bdi>;

function Result({ topup, lookup }: { topup: Topup; lookup: Lookup }) {
  const ended = ENDED[topup.status];
  if (ended) {
    return (
      <>
        <Blocker problem={ended} />
        <Card className="mt-3">
          <KeyValueList
            rows={[
              { k: "مبلغ", v: `${formatAmount(topup.amountMinor)} ریال` },
              { k: "شناسه‌ی پرداخت", v: ltr(topup.id) },
            ]}
          />
        </Card>
      </>
    );
  }
  const paid = topup.status === "succeeded";
  return (
    <div className="pt-6 text-center">
      <Success tone={paid ? "good" : "wait"} />
      <h2 className="mt-4 text-2xl font-extrabold">
        {paid ? "حساب شما شارژ شد" : "در انتظار تأیید بانک"}
      </h2>
      <p className="mt-1 text-xl font-bold text-lapis">{formatAmount(topup.amountMinor)} ریال</p>
      {!paid && (
        <p role="status" className="mx-auto mt-2 max-w-sm text-muted">
          دوباره پرداخت نکنید. اگر پول از کارتتان کم شده، همین‌جا تأیید می‌شود؛ اگر تأیید نشود، بانک
          آن را برمی‌گرداند.
        </p>
      )}
      <Card className="mt-6 text-start">
        <KeyValueList
          rows={[
            { k: "واریز به", v: lookup.pocket(topup.pocketId)?.name ?? "جیب" },
            ...(topup.transactionRef
              ? [{ k: "شناسه‌ی پیگیری", v: ltr(topup.transactionRef) }]
              : [{ k: "شناسه‌ی پرداخت", v: ltr(topup.id) }]),
            ...(topup.gatewayRefId ? [{ k: "پیگیری بانک", v: ltr(topup.gatewayRefId) }] : []),
            ...(topup.cardMasked ? [{ k: "کارت", v: ltr(topup.cardMasked) }] : []),
            { k: "زمان", v: formatJalali(topup.updatedAt, "datetime") },
          ]}
        />
      </Card>
      <LinkButton className="mt-6 w-full" href="/home">
        {paid ? "تمام" : "برگشت به خانه"}
      </LinkButton>
    </div>
  );
}
