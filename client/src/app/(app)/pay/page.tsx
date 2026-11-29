"use client";
import { useMemo, useState } from "react";
import { AmountInput, Button, Card, ChoiceRow, Field, Page, PageHead } from "@/components/ui";
import { Blocker } from "@/features/operations/Blocker";
import { Invoice } from "@/features/operations/Invoice";
import { Receipt } from "@/features/operations/Receipt";
import { SourcePicker } from "@/features/wallet/SourcePicker";
import { useDefaultSource } from "@/features/wallet/use-default-source";
import { fa, parseAmount, rial } from "@/lib/format";
import { PROJECTS, asset } from "@/lib/seed";
import { check, newKey, roundUpOf, useWallet, type Result } from "@/lib/store";

export default function Pay() {
  const w = useWallet();
  const key = useMemo(newKey, []);
  const [pid, setPid] = useState<string | null>(null);
  const [source, setSource] = useDefaultSource();
  const [v, setV] = useState("");
  const [step, setStep] = useState<"form" | "review">("form");
  const [res, setRes] = useState<Result | null>(null);
  const p = PROJECTS.find((x) => x.id === pid);
  const a = p ? asset(p.assetId) : null;
  const n = parseAmount(v);
  const h = w.state.holdings.find((x) => x.id === source);
  const fee = a ? Math.round((n * a.rules.feePct) / 100) : 0;
  const gate = check(w.state, { op: "invest", asset: a ?? undefined });
  const c = check(w.state, {
    op: "invest",
    asset: a ?? undefined,
    amountRial: n,
    available: (h?.amount ?? 0) - fee,
  });

  if (res?.ok)
    return (
      <Page>
        <PageHead title="سرمایه‌گذاری" />
        <Receipt
          tx={res.tx}
          heading="سرمایه‌گذاری انجام شد"
          note="توکن‌ها به بخش سرمایه‌گذاری‌های شما اضافه شد."
        />
      </Page>
    );
  return (
    <Page>
      <PageHead title="سرمایه‌گذاری" sub="یک طرح را انتخاب کنید." back="/home" />
      {!gate.ok ? (
        <Blocker block={gate} />
      ) : !p ? (
        <ul>
          {PROJECTS.map((x) => (
            <li key={x.id} className="border-t border-line py-4 first:border-t-0">
              <ChoiceRow onClick={() => setPid(x.id)}>
                <span className="block font-bold">{x.name}</span>
                <span className="block text-sm text-muted">{x.org}</span>
                <span className="block text-sm">{x.yieldNote}</span>
              </ChoiceRow>
            </li>
          ))}
        </ul>
      ) : step === "form" ? (
        <Card>
          <h2 className="mb-3 font-bold">{p.name}</h2>
          <Field group label="پرداخت از">
            <SourcePicker value={source} onChange={setSource} />
          </Field>
          <Field
            label="مبلغ"
            hint={
              n > 0 && a
                ? `معادل ${fa(n / a.priceRial, a.decimals)} توکن`
                : `هر توکن ${rial(a!.priceRial)}`
            }
          >
            <AmountInput value={v} onChange={setV} />
          </Field>
          <div className="flex gap-2">
            <Button className="flex-1" disabled={n <= 0} onClick={() => setStep("review")}>
              دیدن پیش‌فاکتور
            </Button>
            <Button variant="ghost" onClick={() => setPid(null)}>
              پروژه‌ی دیگر
            </Button>
          </div>
        </Card>
      ) : !c.ok ? (
        <Blocker block={c} onBack={() => setStep("form")} />
      ) : (
        <Invoice
          title="پیش‌فاکتور"
          rows={[
            { k: "پروژه", v: p.name },
            { k: "مبلغ", v: rial(n) },
            { k: `کارمزد (${fa(a!.rules.feePct, 1)}٪)`, v: rial(fee) },
            { k: "جمع پرداختی", v: rial(n + fee), strong: true },
            ...(roundUpOf(w.state, n + fee)
              ? [{ k: "گرد کردن به پس‌انداز", v: rial(roundUpOf(w.state, n + fee)) }]
              : []),
            { k: "توکن دریافتی", v: `${fa(n / a!.priceRial, a!.decimals)} توکن` },
            { k: "دوره‌ی قفل", v: `${fa(a!.rules.lockDays)} روز` },
          ]}
          terms={[
            a!.rules.noWithdrawReason ?? "",
            `تبدیل: ${a!.rules.convertTo.length ? "پس از پایان قفل، به ریال" : "ممکن نیست"}.`,
            p.yieldNote + ".",
          ]}
          confirm="تأیید و پرداخت"
          onConfirm={() => setRes(w.invest(key, p.id, n, source))}
          onBack={() => setStep("form")}
        />
      )}
    </Page>
  );
}
