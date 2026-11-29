"use client";
import { useMemo, useState } from "react";
import { AmountInput, Button, Card, Page, PageHead } from "@/components/ui";
import { Blocker } from "@/features/operations/Blocker";
import { Invoice } from "@/features/operations/Invoice";
import { Receipt } from "@/features/operations/Receipt";
import { parseAmount, rial } from "@/lib/format";
import { check, newKey, useWallet, type Result } from "@/lib/store";

export default function Topup() {
  const w = useWallet();
  const key = useMemo(newKey, []);
  const [v, setV] = useState("");
  const [step, setStep] = useState<"form" | "review">("form");
  const [res, setRes] = useState<Result | null>(null);
  const n = parseAmount(v);
  const c = check(w.state, { op: "topup", amountRial: n });

  if (res?.ok) {
    const s = res.tx.status;
    return (
      <Page>
        <PageHead title="شارژ حساب" />
        {s === "failed" ? (
          <Blocker
            block={{
              ok: false,
              kind: "down",
              title: "پرداخت انجام نشد",
              where: "مبلغی از حساب شما کم یا به آن اضافه نشده.",
              what: "درگاه پرداخت را رد کرد. اگر از حساب بانکی‌تان کم شده باشد، بانک تا ۷۲ ساعت آن را برمی‌گرداند.",
              next: "دوباره شارژ کنید یا درگاه دیگری را امتحان کنید.",
              action: { label: "شارژ دوباره", href: "/home" },
            }}
          />
        ) : (
          <Receipt
            tx={res.tx}
            heading={s === "pending" ? "در انتظار تأیید بانک" : "حساب شارژ شد"}
            note={
              s === "pending"
                ? "معمولاً تا ۱۵ دقیقه روشن می‌شود. دوباره پرداخت نکنید؛ با همین شناسه می‌توانید پیگیری کنید."
                : undefined
            }
          />
        )}
      </Page>
    );
  }
  return (
    <Page>
      <PageHead title="شارژ حساب" sub="چقدر می‌خواهید شارژ کنید؟" back="/home" />
      {!c.ok && c.kind !== "limit" ? (
        <Blocker block={c} />
      ) : step === "form" ? (
        <Card>
          <div className="mb-4">
            <AmountInput
              value={v}
              onChange={setV}
              quick={[
                { label: "۵ میلیون", v: 5e6 },
                { label: "۲۰ میلیون", v: 2e7 },
                { label: "۵۰ میلیون", v: 5e7 },
              ]}
            />
          </div>
          <Button
            className="w-full"
            disabled={n < 10000}
            onClick={() => (c.ok ? setRes(w.topup(key, n)) : setStep("review"))}
          >
            پرداخت با درگاه
          </Button>
          {n > 0 && n < 10000 && (
            <p className="mt-2 text-[13px] text-bad">حداقل شارژ ۱۰٬۰۰۰ ریال است.</p>
          )}
        </Card>
      ) : !c.ok ? (
        <Blocker block={c} onBack={() => setStep("form")} />
      ) : (
        <Invoice
          title="پیش از رفتن به درگاه"
          rows={[
            { k: "مبلغ", v: rial(n), strong: true },
            { k: "کارمزد", v: "رایگان" },
            { k: "مقصد", v: "کیف اصلی" },
          ]}
          confirm="پرداخت با درگاه"
          onConfirm={() => setRes(w.topup(key, n))}
          onBack={() => setStep("form")}
        />
      )}
    </Page>
  );
}
