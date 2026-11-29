"use client";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button, Card, KeyValueList, Success, TextButton } from "@/components/ui";
import { dateTime, fa, rial } from "@/lib/format";
import { asset } from "@/lib/seed";
import type { Tx } from "@/lib/types";

export function Receipt({
  tx,
  heading,
  note,
  extra,
}: {
  tx: Tx;
  heading: string;
  note?: string;
  extra?: ReactNode;
}) {
  const router = useRouter();
  const [more, setMore] = useState(false);
  const a = asset(tx.assetId);
  return (
    <div className="pt-6 text-center">
      <Success tone={tx.status === "pending" ? "wait" : "good"} />
      <div className="stagger mt-4">
        <h2 className="text-2xl font-extrabold">{heading}</h2>
        <p className="mt-1 text-xl font-bold text-lapis">
          {fa(tx.amount, a.decimals)} {a.unit}
        </p>
        {note && <p className="mx-auto mt-2 max-w-sm text-muted">{note}</p>}
        {extra}
        <Button className="mt-6 w-full" onClick={() => router.push("/home")}>
          تمام
        </Button>
        <TextButton className="mt-3" aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? "بستن جزئیات" : "جزئیات و شناسه‌ی پیگیری"}
        </TextButton>
      </div>
      {more && (
        <Card className="sheet-in mt-3 text-start">
          <KeyValueList
            rows={[
              ...(tx.fee ? [{ k: "کارمزد", v: rial(tx.fee) }] : []),
              ...(tx.net ? [{ k: "مبلغ خالص رسیده به طرح", v: rial(tx.net) }] : []),
              ...(tx.calc ? [{ k: "محاسبه", v: tx.calc }] : []),
              ...(tx.ruleNote ? [{ k: "شرط", v: tx.ruleNote }] : []),
              { k: "زمان", v: dateTime(tx.at) },
              { k: "شناسه‌ی پیگیری", v: <span dir="ltr">{tx.ref}</span> },
            ]}
          />
        </Card>
      )}
    </div>
  );
}
