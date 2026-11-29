"use client";
import { useParams } from "next/navigation";
import { useState } from "react";
import {
  Banner,
  Button,
  Card,
  Empty,
  KeyValueList,
  LinkButton,
  Page,
  PageHead,
} from "@/components/ui";
import { TxPill, txAmount } from "@/features/activity/TxRow";
import { dateTime, rial } from "@/lib/format";
import { useWallet } from "@/lib/store";

export default function TxDetail() {
  const { id } = useParams<{ id: string }>();
  const { state, addDispute } = useWallet();
  const [sent, setSent] = useState(false);
  const t = state.txs.find((x) => x.id === id);
  if (!t)
    return (
      <Page>
        <Empty
          title="این تراکنش پیدا نشد."
          action={<LinkButton href="/activity">گردش حساب</LinkButton>}
        />
      </Page>
    );
  return (
    <Page>
      <PageHead back="/activity" title={t.title} sub={t.detail} action={<TxPill s={t.status} />} />
      {t.status === "pending" && t.type === "topup" && (
        <Banner tone="warn">
          پول شما نزد بانک است و امین منتظر تأیید آن است. دوباره پرداخت نکنید.
        </Banner>
      )}
      {t.status === "returned" && (
        <Banner tone="bad">
          مبلغ به حساب شما برگشت و کارمزدی کم نشد. حساب بانکی را بررسی کنید و دوباره برداشت کنید.
        </Banner>
      )}
      <Card>
        <KeyValueList
          rows={[
            { k: "مقدار", v: txAmount(t), strong: true },
            ...(t.fee ? [{ k: "کارمزد", v: rial(t.fee) }] : []),
            ...(t.net ? [{ k: "مبلغ خالص رسیده به طرح", v: rial(t.net) }] : []),
            ...(t.calc ? [{ k: "محاسبه", v: t.calc }] : []),
            ...(t.ruleNote ? [{ k: "شرط", v: t.ruleNote }] : []),
            { k: "جیب", v: t.pocketName },
            { k: "زمان", v: dateTime(t.at) },
            { k: "شناسه‌ی پیگیری", v: <span dir="ltr">{t.ref}</span> },
          ]}
        />
      </Card>
      <div className="mt-4">
        {sent ? (
          <Banner tone="good">درخواست پیگیری ثبت شد. پاسخ را در اعلان‌ها می‌بینید.</Banner>
        ) : (
          <Button
            variant="ghost"
            onClick={() => {
              addDispute(`${t.title} (${t.ref})`);
              setSent(true);
            }}
          >
            اعلام اختلاف
          </Button>
        )}
      </div>
    </Page>
  );
}
