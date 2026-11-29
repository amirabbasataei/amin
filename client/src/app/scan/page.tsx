"use client";
import { useMemo, useState } from "react";
import {
  AmountInput,
  Blocker,
  Button,
  Invoice,
  Page,
  PageHead,
  Receipt,
  Sheet,
  SourcePicker,
  useDefaultSource,
} from "@/components/ui";
import { check, newKey, roundUpOf, useWallet, type Result } from "@/lib/store";
import { MERCHANTS } from "@/lib/seed";
import { parseAmount, rial } from "@/lib/format";

export default function Scan() {
  const w = useWallet();
  const key = useMemo(newKey, []);
  const [merchant, setMerchant] = useState<string | null>(null);
  const [v, setV] = useState("");
  const [source, setSource] = useDefaultSource();
  const [step, setStep] = useState<"form" | "review">("form");
  const [res, setRes] = useState<Result | null>(null);
  const n = parseAmount(v);
  const h = w.state.holdings.find((x) => x.id === source);
  const m = MERCHANTS.find((x) => x.id === merchant);
  const gate = check(w.state, { op: "pay" });
  const c = check(w.state, { op: "pay", amountRial: n, holding: h, available: h?.amount ?? 0 });
  const round = roundUpOf(w.state, n);

  if (res?.ok)
    return (
      <Page>
        <PageHead title="پرداخت" />
        <Receipt tx={res.tx} heading="پرداخت شد" note={res.tx.calc} />
      </Page>
    );
  return (
    <Page>
      <PageHead title="پرداخت با QR" back="/home" />
      {!gate.ok ? (
        <Blocker block={gate} />
      ) : !m ? (
        <div className="text-center">
          <div className="scanner mx-auto">
            <span className="scan-line" />
          </div>
          <p className="mt-4 text-muted">کد QR فروشگاه را در کادر بگیرید.</p>
          <p className="mb-3 mt-5 text-sm font-semibold">
            نسخه‌ی نمایشی: یک فروشگاه را انتخاب کنید
          </p>
          <div className="stagger flex flex-col gap-2">
            {MERCHANTS.map((x) => (
              <Button key={x.id} variant="ghost" onClick={() => setMerchant(x.id)}>
                {x.name}
              </Button>
            ))}
          </div>
        </div>
      ) : step === "form" ? (
        <Sheet className="sheet-in">
          <h2 className="mb-2 text-center text-lg font-extrabold">{m.name}</h2>
          <div className="mb-4">
            <AmountInput value={v} onChange={setV} />
          </div>
          <div className="mb-4">
            <span className="mb-1.5 block text-sm font-semibold">پرداخت از</span>
            <SourcePicker value={source} onChange={setSource} />
          </div>
          <Button className="w-full" disabled={n <= 0} onClick={() => setStep("review")}>
            ادامه
          </Button>
        </Sheet>
      ) : !c.ok ? (
        <Blocker block={c} onBack={() => setStep("form")} />
      ) : (
        <Invoice
          title="تأیید پرداخت"
          rows={[
            { k: "به", v: m.name },
            { k: "مبلغ", v: rial(n), strong: true },
            { k: "کارمزد", v: "رایگان" },
            ...(round ? [{ k: "گرد کردن به پس‌انداز", v: rial(round) }] : []),
          ]}
          confirm="پرداخت"
          onConfirm={() => setRes(w.payQr(key, m.id, n, source))}
          onBack={() => setStep("form")}
        />
      )}
    </Page>
  );
}
