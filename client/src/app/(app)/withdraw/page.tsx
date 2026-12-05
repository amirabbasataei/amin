"use client";
import Link from "next/link";
import { useState } from "react";
import { AmountInput, Button, Card, Field, Select } from "@/components/ui";
import { OperationFlow } from "@/features/operations/OperationFlow";
import { useOperation } from "@/features/operations/use-operation";
import { SourcePicker } from "@/features/wallet/SourcePicker";
import { useDefaultSource } from "@/features/wallet/use-default-source";
import { demoMinor, demoNumber } from "@/lib/demo-amount";
import { rial } from "@/lib/format";
import { LIMITS, WITHDRAW_FEE } from "@/lib/seed";
import { check, problemOf, useDemoStore } from "@/lib/store";

export default function Withdraw() {
  const w = useDemoStore();
  const op = useOperation();
  const [source, setSource] = useDefaultSource();
  const [bank, setBank] = useState(
    w.state.banks.find((b) => b.verified)?.id ?? w.state.banks[0]?.id ?? "",
  );
  const [v, setV] = useState("");
  const n = demoNumber(v);
  const h = w.state.holdings.find((x) => x.id === source);
  const available = (h?.amount ?? 0) - WITHDRAW_FEE;
  const gate = check(w.state, { op: "withdraw" });
  const c = check(w.state, { op: "withdraw", amountRial: n, bankId: bank, holding: h, available });
  const b = w.state.banks.find((x) => x.id === bank);

  return (
    <OperationFlow
      op={op}
      head={{ title: "برداشت", sub: "چقدر می‌خواهید برداشت کنید؟", back: "/home" }}
      gate={problemOf(gate)}
      problem={problemOf(c)}
      form={() => (
        <Card>
          <Field
            label="مبلغ"
            hint={`سقف برداشت امروز: ${rial(LIMITS[w.state.kyc].withdraw - w.state.usedToday.withdraw)}`}
          >
            <AmountInput
              value={v}
              onChange={setV}
              quick={
                available > 0 ? [{ label: "همه‌ی موجودی", v: demoMinor(available) }] : undefined
              }
            />
          </Field>
          <Field group label="برداشت از">
            <SourcePicker value={source} onChange={setSource} />
          </Field>
          <Field
            label="به حساب"
            hint={
              <Link className="text-lapis" href="/settings">
                افزودن یا تأیید حساب بانکی
              </Link>
            }
          >
            <Select value={bank} onChange={(e) => setBank(e.target.value)}>
              {w.state.banks.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.bank}
                  {x.verified ? "" : " (تأییدنشده)"}
                </option>
              ))}
            </Select>
          </Field>
          <Button className="w-full" disabled={n <= 0} onClick={op.toReview}>
            ادامه
          </Button>
        </Card>
      )}
      invoice={() => ({
        title: "تأیید برداشت",
        rows: [
          { k: "مبلغ واریزی", v: rial(n), strong: true },
          { k: "کارمزد", v: rial(WITHDRAW_FEE) },
          { k: "کسر از حساب", v: rial(n + WITHDRAW_FEE) },
          { k: "حساب مقصد", v: b?.bank },
          { k: "زمان تقریبی واریز", v: "تا ۲۴ ساعت کاری" },
        ],
        confirm: "تأیید و برداشت",
        submit: (key) => w.withdraw(key, source, n, bank),
      })}
      done={(tx) =>
        tx.status === "returned"
          ? {
              problem: {
                code: "PAYOUT_RETURNED",
                params: { amount: tx.amount, pocket: tx.pocketName },
              },
            }
          : {
              heading: "درخواست برداشت ثبت شد",
              note: "تا پایان چرخه‌ی پایای بعدی به حساب شما می‌رسد؛ معمولاً تا ۲۴ ساعت کاری.",
            }
      }
    />
  );
}
