"use client";
import { useState } from "react";
import { AmountInput, Button, Card } from "@/components/ui";
import { OperationFlow } from "@/features/operations/OperationFlow";
import { useOperation } from "@/features/operations/use-operation";
import { demoNumber } from "@/lib/demo-amount";
import { rial } from "@/lib/format";
import { check, problemOf, useDemoStore } from "@/lib/store";

export default function Topup() {
  const w = useDemoStore();
  const op = useOperation();
  const [v, setV] = useState("");
  const n = demoNumber(v);
  const c = check(w.state, { op: "topup", amountRial: n });
  const problem = problemOf(c);
  const submit = (key: string) => w.topup(key, n);

  return (
    <OperationFlow
      op={op}
      head={{ title: "شارژ حساب", sub: "چقدر می‌خواهید شارژ کنید؟", back: "/home" }}
      // A daily limit is explained at review; anything else stops the page right away.
      gate={problem?.code === "DAILY_LIMIT" ? null : problem}
      problem={problem}
      form={() => (
        <Card>
          <div className="mb-4">
            <AmountInput
              value={v}
              onChange={setV}
              quick={[
                { label: "۵ میلیون", v: "5000000" },
                { label: "۲۰ میلیون", v: "20000000" },
                { label: "۵۰ میلیون", v: "50000000" },
              ]}
            />
          </div>
          <Button
            className="w-full"
            disabled={n < 10000 || op.submitting}
            onClick={() => (c.ok ? void op.run(submit) : op.toReview())}
          >
            پرداخت با درگاه
          </Button>
          {n > 0 && n < 10000 && (
            <p className="mt-2 text-[13px] text-bad">حداقل شارژ ۱۰٬۰۰۰ ریال است.</p>
          )}
        </Card>
      )}
      invoice={() => ({
        title: "پیش از رفتن به درگاه",
        rows: [
          { k: "مبلغ", v: rial(n), strong: true },
          { k: "کارمزد", v: "رایگان" },
          { k: "مقصد", v: "کیف اصلی" },
        ],
        confirm: "پرداخت با درگاه",
        submit,
      })}
      done={(tx) =>
        tx.status === "failed"
          ? { problem: { code: "PAYMENT_FAILED" } }
          : {
              heading: tx.status === "pending" ? "در انتظار تأیید بانک" : "حساب شارژ شد",
              note:
                tx.status === "pending"
                  ? "معمولاً تا ۱۵ دقیقه روشن می‌شود. دوباره پرداخت نکنید؛ با همین شناسه می‌توانید پیگیری کنید."
                  : undefined,
            }
      }
    />
  );
}
