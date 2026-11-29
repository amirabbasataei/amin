"use client";
import { useMemo, useState } from "react";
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
  Section,
  Sheet,
  SourcePicker,
  TxRow,
  useDefaultSource,
} from "@/components/ui";
import { check, newKey, useWallet, type Result } from "@/lib/store";
import { PLANS, asset } from "@/lib/seed";
import { fa, parseAmount, rial } from "@/lib/format";

const impact: Record<string, { k: string; v: string }[]> = {
  school: [
    { k: "تأمین‌شده", v: "۶۲٪ نیاز طرح" },
    { k: "آخرین گزارش", v: "دیوارچینی طبقه‌ی اول تمام شد" },
    { k: "مصرف منابع", v: "۴٫۱ میلیارد ریال، مصالح و دستمزد" },
  ],
  water: [
    { k: "تأمین‌شده", v: "۸۶٪ نیاز طرح" },
    { k: "آخرین گزارش", v: "لوله‌کشی دو روستا تمام شد" },
    { k: "مصرف منابع", v: "۲٫۶ میلیارد ریال، لوله و پمپ" },
  ],
};

export default function Give() {
  const w = useWallet();
  const key = useMemo(newKey, []);
  const [pid, setPid] = useState<string | null>(null);
  const [kind, setKind] = useState<"donate" | "waqf">("donate");
  const [source, setSource] = useDefaultSource();
  const [v, setV] = useState("");
  const [step, setStep] = useState<"form" | "review">("form");
  const [res, setRes] = useState<Result | null>(null);
  const p = PLANS.find((x) => x.id === pid);
  const a = asset(kind === "waqf" ? "qtr-waqf" : "qtr-charity");
  const n = parseAmount(v);
  const h = w.state.holdings.find((x) => x.id === source);
  const fee = Math.round((n * a.rules.feePct) / 100);
  const c = check(w.state, { op: "give", asset: a, amountRial: n, available: h?.amount ?? 0 });
  const gate = check(w.state, { op: "give", asset: asset("qtr-charity") });
  const history = w.state.txs.filter((t) => t.type === "donate" || t.type === "waqf");

  if (res?.ok)
    return (
      <Page>
        <PageHead title="کمک و وقف" />
        <Receipt
          tx={res.tx}
          heading="از همراهی شما سپاسگزاریم"
          note="سهم شما ثبت شد و گزارش این طرح را در جیب کریمان می‌بینید."
        />
      </Page>
    );
  return (
    <Page>
      <PageHead
        title="کمک و وقف"
        sub="یک طرح را انتخاب کنید و گزارش مصرفش را ببینید."
        back="/home"
      />
      {!gate.ok ? (
        <Blocker block={gate} />
      ) : !p ? (
        <>
          {PLANS.map((x) => (
            <Section key={x.id}>
              <Sheet>
                <h2 className="font-bold">{x.name}</h2>
                <p className="text-sm text-muted">
                  {x.org}
                  {x.verified ? "؛ تأییدشده" : ""}
                </p>
                <div className="my-3 h-2 overflow-hidden rounded-full bg-lapis-soft">
                  <div
                    className="bar-anim h-full bg-firoozeh"
                    style={{ width: `${(x.raised / x.need) * 100}%` }}
                  />
                </div>
                <p className="mb-2 text-sm">
                  {rial(x.raised)} از {rial(x.need)}
                </p>
                <dl className="mb-3 text-sm">
                  {impact[x.id].slice(1).map((r) => (
                    <div key={r.k}>
                      <dt className="inline text-muted">{r.k}: </dt>
                      <dd className="inline">{r.v}</dd>
                    </div>
                  ))}
                </dl>
                <Button onClick={() => setPid(x.id)}>کمک به این طرح</Button>
              </Sheet>
            </Section>
          ))}
          {history.length > 0 && (
            <Section title="سوابق کمک و وقف شما">
              {history.map((t) => (
                <TxRow key={t.id} t={t} />
              ))}
            </Section>
          )}
        </>
      ) : step === "form" ? (
        <Sheet>
          <h2 className="mb-3 font-bold">{p.name}</h2>
          <fieldset className="mb-4">
            <legend className="mb-1.5 text-sm font-semibold">نوع مشارکت</legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["donate", "کمک", "صرف هزینه‌های طرح می‌شود"],
                  ["waqf", "وقف", "اصل مال می‌ماند و منفعتش صرف طرح می‌شود"],
                ] as const
              ).map(([k, l, d]) => (
                <label
                  key={k}
                  className={`cursor-pointer rounded-xl border p-3 ${kind === k ? "border-lapis bg-lapis-soft" : "border-line"}`}
                >
                  <input
                    type="radio"
                    className="sr-only"
                    checked={kind === k}
                    onChange={() => setKind(k)}
                  />
                  <span className="block font-semibold">{l}</span>
                  <span className="block text-[13px] leading-5 text-muted">{d}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="پرداخت از">
            <SourcePicker value={source} onChange={setSource} />
          </Field>
          <Field label="مبلغ">
            <AmountInput
              value={v}
              onChange={setV}
              quick={[
                { label: "۱ میلیون", v: 1e6 },
                { label: "۵ میلیون", v: 5e6 },
              ]}
            />
          </Field>
          <div className="flex gap-2">
            <Button className="flex-1" disabled={n <= 0} onClick={() => setStep("review")}>
              ادامه
            </Button>
            <Button variant="ghost" onClick={() => setPid(null)}>
              طرح دیگر
            </Button>
          </div>
        </Sheet>
      ) : !c.ok ? (
        <Blocker block={c} onBack={() => setStep("form")} />
      ) : (
        <>
          <Banner tone="warn">
            شرایط لغو {kind === "waqf" ? "وقف" : "کمک"} هنوز با مشاور شرعی و حقوقی نهایی نشده است.
          </Banner>
          <Invoice
            title="پیش از تأیید"
            rows={[
              { k: "طرح", v: p.name },
              { k: "نوع", v: kind === "waqf" ? "وقف" : "کمک" },
              { k: "مبلغ پرداختی", v: rial(n) },
              { k: `کارمزد (${fa(a.rules.feePct, 1)}٪)`, v: rial(fee) },
              { k: "مبلغ خالص رسیده به طرح", v: rial(n - fee), strong: true },
            ]}
            terms={[a.rules.noWithdrawReason ?? ""]}
            confirm={kind === "waqf" ? "تأیید و وقف" : "تأیید و کمک"}
            onConfirm={() => setRes(w.give(key, p.id, kind, n, source))}
            onBack={() => setStep("form")}
          />
        </>
      )}
    </Page>
  );
}
