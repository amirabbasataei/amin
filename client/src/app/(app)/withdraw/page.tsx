"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AmountInput, Button, Card, Field, Page, PageHead, Select } from "@/components/ui";
import { Blocker } from "@/features/operations/Blocker";
import { Invoice } from "@/features/operations/Invoice";
import { Receipt } from "@/features/operations/Receipt";
import { SourcePicker } from "@/features/wallet/SourcePicker";
import { useDefaultSource } from "@/features/wallet/use-default-source";
import { parseAmount, rial } from "@/lib/format";
import { LIMITS, WITHDRAW_FEE } from "@/lib/seed";
import { check, newKey, useWallet, type Result } from "@/lib/store";

export default function Withdraw() {
  const w = useWallet();
  const key = useMemo(newKey, []);
  const [source, setSource] = useDefaultSource();
  const [bank, setBank] = useState(
    w.state.banks.find((b) => b.verified)?.id ?? w.state.banks[0]?.id ?? "",
  );
  const [v, setV] = useState("");
  const [step, setStep] = useState<"form" | "review">("form");
  const [res, setRes] = useState<Result | null>(null);
  const n = parseAmount(v);
  const h = w.state.holdings.find((x) => x.id === source);
  const available = (h?.amount ?? 0) - WITHDRAW_FEE;
  const gate = check(w.state, { op: "withdraw" });
  const c = check(w.state, { op: "withdraw", amountRial: n, bankId: bank, holding: h, available });
  const b = w.state.banks.find((x) => x.id === bank);

  if (res?.ok) {
    const r = res.tx.status === "returned";
    return (
      <Page>
        <PageHead title="برداشت" />
        {r ? (
          <Blocker
            block={{
              ok: false,
              kind: "bank",
              title: "برداشت ناموفق؛ مبلغ به حساب شما برگشت",
              where: `${rial(res.tx.amount)} در ${res.tx.pocketName} است و کارمزدی کم نشده.`,
              what: "بانک مقصد واریز را برگشت زد.",
              next: "شماره‌ی شبا را بررسی کنید و دوباره برداشت کنید.",
              action: { label: "حساب‌های بانکی", href: "/settings" },
            }}
          />
        ) : (
          <Receipt
            tx={res.tx}
            heading="درخواست برداشت ثبت شد"
            note="تا پایان چرخه‌ی پایای بعدی به حساب شما می‌رسد؛ معمولاً تا ۲۴ ساعت کاری."
          />
        )}
      </Page>
    );
  }
  return (
    <Page>
      <PageHead title="برداشت" sub="چقدر می‌خواهید برداشت کنید؟" back="/home" />
      {!gate.ok ? (
        <Blocker block={gate} />
      ) : step === "form" ? (
        <Card>
          <Field
            label="مبلغ"
            hint={`سقف برداشت امروز: ${rial(LIMITS[w.state.kyc].withdraw - w.state.usedToday.withdraw)}`}
          >
            <AmountInput
              value={v}
              onChange={setV}
              quick={available > 0 ? [{ label: "همه‌ی موجودی", v: available }] : undefined}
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
          <Button className="w-full" disabled={n <= 0} onClick={() => setStep("review")}>
            ادامه
          </Button>
        </Card>
      ) : !c.ok ? (
        <Blocker block={c} onBack={() => setStep("form")} />
      ) : (
        <Invoice
          title="تأیید برداشت"
          rows={[
            { k: "مبلغ واریزی", v: rial(n), strong: true },
            { k: "کارمزد", v: rial(WITHDRAW_FEE) },
            { k: "کسر از حساب", v: rial(n + WITHDRAW_FEE) },
            { k: "حساب مقصد", v: b?.bank },
            { k: "زمان تقریبی واریز", v: "تا ۲۴ ساعت کاری" },
          ]}
          confirm="تأیید و برداشت"
          onConfirm={() => setRes(w.withdraw(key, source, n, bank))}
          onBack={() => setStep("form")}
        />
      )}
    </Page>
  );
}
