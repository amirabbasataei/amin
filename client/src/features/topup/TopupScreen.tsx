"use client";
import { useEffect, useState } from "react";
import { AmountInput, Button, Card, Field, Select } from "@/components/ui";
import { Loaded } from "@/features/errors/QueryState";
import { apiProblem } from "@/features/operations/api-problem";
import { OperationFlow } from "@/features/operations/OperationFlow";
import { useOperation, type Submit } from "@/features/operations/use-operation";
import { usePockets } from "@/features/wallet/hooks";
import { formatAmount } from "@/lib/format";
import { isPositive } from "@/lib/money";
import { safeExternalUrl } from "@/lib/safe-href";
import { createTopup } from "./api";
import { leaveFor } from "./leave";

const QUICK = [
  { label: "۵ میلیون", v: "5000000" },
  { label: "۲۰ میلیون", v: "20000000" },
  { label: "۵۰ میلیون", v: "50000000" },
];

/**
 * Top-up: choose the amount and the pocket, review, and go to the gateway. Minimums, limits and whether the
 * customer may pay at all are the server's answers to the confirm button; nothing is decided here.
 */
export function TopupScreen() {
  const op = useOperation();
  const pockets = usePockets();
  const [amount, setAmount] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const pocket =
    pockets.data?.find((p) => p.id === chosen) ?? pockets.data?.find((p) => p.code === "main");

  // "Back" from the gateway can restore this page exactly as it was left, mid-submit.
  const { comeBack } = op;
  useEffect(() => {
    const restored = (e: PageTransitionEvent) => {
      if (e.persisted) comeBack();
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, [comeBack]);

  const submit: Submit = async (key) => {
    if (!pocket) return { ok: false, problem: apiProblem(null) };
    try {
      const started = await createTopup({ pocketId: pocket.id, amountMinor: amount }, key);
      const url = safeExternalUrl(started.redirectUrl);
      if (!url) return { ok: false, problem: { code: "PSP_UNAVAILABLE" } };
      leaveFor(url);
      return { ok: true, leaving: true };
    } catch (e) {
      return { ok: false, problem: apiProblem(e) };
    }
  };

  return (
    <OperationFlow
      op={op}
      head={{ title: "شارژ حساب", sub: "چقدر می‌خواهید شارژ کنید؟", back: "/home" }}
      form={() => (
        <Loaded queries={{ pockets }}>
          {(data) => (
            <Card>
              <div className="mb-4">
                <AmountInput value={amount} onChange={setAmount} quick={QUICK} />
              </div>
              <Field label="واریز به">
                <Select value={pocket?.id ?? ""} onChange={(e) => setChosen(e.target.value)}>
                  {data.pockets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button
                className="w-full"
                disabled={!isPositive(amount) || !pocket}
                onClick={op.toReview}
              >
                ادامه
              </Button>
            </Card>
          )}
        </Loaded>
      )}
      invoice={() => ({
        title: "پیش از رفتن به درگاه",
        rows: [
          { k: "مبلغ", v: `${formatAmount(amount)} ریال`, strong: true },
          { k: "واریز به", v: pocket?.name ?? "" },
          { k: "روش پرداخت", v: "درگاه بانکی" },
        ],
        terms: [
          "همین مبلغ به جیب شما اضافه می‌شود.",
          "کارمزد احتمالی درگاه در صفحه‌ی پرداخت دیده می‌شود.",
        ],
        confirm: "رفتن به درگاه",
        submit,
      })}
    />
  );
}
