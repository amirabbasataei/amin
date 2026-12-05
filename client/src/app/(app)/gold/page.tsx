"use client";
import { useState } from "react";
import {
  AmountInput,
  Banner,
  Button,
  Card,
  Field,
  SegmentedControl,
  SegmentedPanel,
} from "@/components/ui";
import { OperationFlow } from "@/features/operations/OperationFlow";
import { useOperation } from "@/features/operations/use-operation";
import { SourcePicker } from "@/features/wallet/SourcePicker";
import { useDefaultSource } from "@/features/wallet/use-default-source";
import { demoNumber } from "@/lib/demo-amount";
import { fa, faDigits, rial } from "@/lib/format";
import { asset } from "@/lib/seed";
import { check, problemOf, roundUpOf, useDemoStore } from "@/lib/store";

type Mode = "buy" | "sell";
const MODES = [
  ["buy", "خرید"],
  ["sell", "فروش"],
] as const;

export default function Gold() {
  const w = useDemoStore();
  const op = useOperation({ quoteSeconds: 60 });
  const g = asset("gold");
  const [mode, setMode] = useState<Mode>("buy");
  const [source, setSource] = useDefaultSource();
  const [v, setV] = useState("");
  const n = demoNumber(v, mode === "buy" ? 0 : 3);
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
  const round = roundUpOf(w.state, gross + fee);

  return (
    <OperationFlow
      op={op}
      head={{
        title: "طلا",
        sub: `نرخ هر گرم: ${rial(g.priceRial)}. موجودی شما: ${fa(free, 3)} گرم.`,
        back: "/home",
      }}
      problem={problemOf(c)}
      frame={(body) => (
        <>
          <Banner tone="warn">نرخ و پشتوانه نمونه‌اند؛ {g.statusNote}.</Banner>
          <SegmentedControl
            id="gold-mode"
            label="نوع معامله"
            className="mb-4"
            options={MODES}
            value={mode}
            onChange={(m) => {
              setMode(m);
              setV("");
              op.reset();
            }}
          />
          <SegmentedPanel id="gold-mode" value={mode}>
            {body}
          </SegmentedPanel>
        </>
      )}
      form={() => (
        <Card>
          {mode === "buy" && (
            <Field group label="پرداخت از">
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
            onClick={op.toReview}
          >
            دیدن پیش‌فاکتور
          </Button>
          {mode === "sell" && n > free && (
            <p className="mt-2 text-[13px] text-bad">بیشتر از موجودی طلای شماست.</p>
          )}
        </Card>
      )}
      invoice={() => ({
        title: mode === "buy" ? "پیش‌فاکتور خرید" : "پیش‌فاکتور فروش",
        rows: [
          { k: "مقدار", v: `${fa(mode === "buy" ? n / g.priceRial : n, 3)} گرم`, strong: true },
          { k: "نرخ هر گرم", v: rial(g.priceRial) },
          { k: "اعتبار نرخ", v: `${faDigits(op.quote.secondsLeft ?? 0)} ثانیه` },
          { k: `کارمزد (${fa(g.rules.feePct, 1)}٪)`, v: rial(fee) },
          {
            k: mode === "buy" ? "جمع پرداختی" : "دریافتی شما",
            v: rial(mode === "buy" ? gross + fee : gross - fee),
            strong: true,
          },
          { k: "پشتوانه", v: "تعیین نشده" },
          ...(mode === "buy" && round ? [{ k: "گرد کردن به پس‌انداز", v: rial(round) }] : []),
        ],
        confirm: mode === "buy" ? "تأیید خرید" : "تأیید فروش",
        submit: (key) => (mode === "buy" ? w.goldBuy(key, source, n) : w.goldSell(key, n)),
      })}
      done={() => ({
        heading: mode === "buy" ? "خرید طلا انجام شد" : "فروش طلا انجام شد",
      })}
    />
  );
}
