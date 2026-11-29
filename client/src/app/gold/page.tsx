"use client";
import { useEffect, useMemo, useState } from "react";
import {
  AmountInput,
  Banner,
  Blocker,
  Button,
  Field,
  Invoice,
  Page,
  PageHead,
  Receipt,
  Sheet,
  SourcePicker,
  useDefaultSource,
} from "@/components/ui";
import { check, newKey, roundUpOf, useWallet, type Result } from "@/lib/store";
import { asset } from "@/lib/seed";
import { fa, faDigits, parseAmount, rial } from "@/lib/format";

export default function Gold() {
  const w = useWallet();
  const key = useMemo(newKey, []);
  const g = asset("gold");
  const [mode, setMode] = useState<"buy" | "sell">("buy");
  const [source, setSource] = useDefaultSource();
  const [v, setV] = useState("");
  const [step, setStep] = useState<"form" | "review">("form");
  const [left, setLeft] = useState(60);
  const [res, setRes] = useState<Result | null>(null);
  const n = parseAmount(v);
  const free =
    w.state.holdings.find((h) => h.assetId === "gold" && h.state === "free")?.amount ?? 0;
  const h = w.state.holdings.find((x) => x.id === source);
  const gross = mode === "buy" ? n : n * g.priceRial;
  const fee = Math.round((gross * g.rules.feePct) / 100);
  const c = check(w.state, {
    op: "gold",
    asset: g,
    amountRial: gross,
    available: mode === "buy" ? (h?.amount ?? 0) - fee : undefined,
  });

  useEffect(() => {
    if (step !== "review") return;
    setLeft(60);
    const t = setInterval(() => setLeft((x) => Math.max(0, x - 1)), 1000);
    return () => clearInterval(t);
  }, [step]);

  if (res?.ok)
    return (
      <Page>
        <PageHead title="طلا" />
        <Receipt tx={res.tx} heading={mode === "buy" ? "خرید طلا انجام شد" : "فروش طلا انجام شد"} />
      </Page>
    );
  return (
    <Page>
      <PageHead
        title="طلا"
        sub={`نرخ هر گرم: ${rial(g.priceRial)}. موجودی شما: ${fa(free, 3)} گرم.`}
        back="/home"
      />
      <Banner tone="warn">نرخ و پشتوانه نمونه‌اند؛ {g.statusNote}.</Banner>
      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-lapis-soft p-1" role="tablist">
        {(["buy", "sell"] as const).map((m) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            className={`min-h-10 rounded-lg text-sm font-semibold ${mode === m ? "bg-sheet" : "text-lapis-deep"}`}
            onClick={() => {
              setMode(m);
              setV("");
              setStep("form");
            }}
          >
            {m === "buy" ? "خرید" : "فروش"}
          </button>
        ))}
      </div>
      {step === "form" ? (
        <Sheet>
          {mode === "buy" && (
            <Field label="پرداخت از">
              <SourcePicker value={source} onChange={setSource} />
            </Field>
          )}
          <Field
            label={mode === "buy" ? "مبلغ خرید" : "مقدار فروش"}
            hint={
              n > 0
                ? mode === "buy"
                  ? `معادل ${fa(n / g.priceRial, 3)} گرم`
                  : `معادل ${rial(gross)}`
                : undefined
            }
          >
            <AmountInput
              value={v}
              onChange={setV}
              unit={mode === "buy" ? "ریال" : "گرم"}
              decimals={mode === "buy" ? 0 : 3}
            />
          </Field>
          <Button
            className="w-full"
            disabled={n <= 0 || (mode === "sell" && n > free)}
            onClick={() => setStep("review")}
          >
            دیدن پیش‌فاکتور
          </Button>
          {mode === "sell" && n > free && (
            <p className="mt-2 text-[13px] text-bad">بیشتر از موجودی طلای شماست.</p>
          )}
        </Sheet>
      ) : !c.ok ? (
        <Blocker block={c} onBack={() => setStep("form")} />
      ) : left === 0 ? (
        <Sheet>
          <h2 className="text-lg font-bold">مهلت این نرخ تمام شد</h2>
          <p className="mb-3 text-muted">برای ادامه، نرخ جدید بگیرید.</p>
          <Button onClick={() => setLeft(60)}>گرفتن نرخ جدید</Button>
        </Sheet>
      ) : (
        <Invoice
          title={mode === "buy" ? "پیش‌فاکتور خرید" : "پیش‌فاکتور فروش"}
          rows={[
            { k: "مقدار", v: `${fa(mode === "buy" ? n / g.priceRial : n, 3)} گرم`, strong: true },
            { k: "نرخ هر گرم", v: rial(g.priceRial) },
            { k: "اعتبار نرخ", v: `${faDigits(left)} ثانیه` },
            { k: `کارمزد (${fa(g.rules.feePct, 1)}٪)`, v: rial(fee) },
            {
              k: mode === "buy" ? "جمع پرداختی" : "دریافتی شما",
              v: rial(mode === "buy" ? gross + fee : gross - fee),
              strong: true,
            },
            { k: "پشتوانه", v: "تعیین نشده" },
            ...(mode === "buy" && roundUpOf(w.state, gross + fee)
              ? [{ k: "گرد کردن به پس‌انداز", v: rial(roundUpOf(w.state, gross + fee)) }]
              : []),
          ]}
          confirm={mode === "buy" ? "تأیید خرید" : "تأیید فروش"}
          onConfirm={() => setRes(mode === "buy" ? w.goldBuy(key, source, n) : w.goldSell(key, n))}
          onBack={() => setStep("form")}
        />
      )}
    </Page>
  );
}
