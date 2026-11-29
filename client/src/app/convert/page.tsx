"use client";
import { useMemo, useState } from "react";
import {
  AmountInput,
  Blocker,
  Button,
  Field,
  Invoice,
  Page,
  PageHead,
  Receipt,
  Sheet,
  STATE_LABEL,
  inputCls,
} from "@/components/ui";
import { check, newKey, useWallet, type Block, type Result } from "@/lib/store";
import { CONVERT_FEE_PCT, asset } from "@/lib/seed";
import { date, fa, parseAmount, rial } from "@/lib/format";

export default function Convert() {
  const w = useWallet();
  const key = useMemo(newKey, []);
  const list = w.state.holdings.filter((h) => asset(h.assetId).kind !== "qatreh");
  const [hid, setHid] = useState(
    list.find((h) => h.assetId === "amn-solar")?.id ?? list[0]?.id ?? "",
  );
  const [v, setV] = useState("");
  const [step, setStep] = useState<"form" | "review">("form");
  const [res, setRes] = useState<Result | null>(null);
  const h = list.find((x) => x.id === hid);
  const a = h ? asset(h.assetId) : asset("rial");
  const toId = a.rules.convertTo[0];
  const to = toId ? asset(toId) : null;
  const n = parseAmount(v);
  const gate = check(w.state, { op: "convert", holding: h });

  let rule: Block | null = null;
  if (h && !to)
    rule = {
      ok: false,
      kind: "rule",
      title: "این دارایی قابل تبدیل نیست",
      where: "دارایی شما بدون تغییر در همین جیب است.",
      what: a.rules.noWithdrawReason ?? "قانون این دارایی اجازه‌ی تبدیل نمی‌دهد.",
      next: h.unlockAt
        ? `تاریخ آزاد شدن: ${date(h.unlockAt)}`
        : "تا پایان دوره می‌توانید سودش را دریافت کنید.",
    };
  else if (h?.state === "locked")
    rule = {
      ok: false,
      kind: "rule",
      title: "این موجودی هنوز قفل است",
      where: "دارایی شما بدون تغییر در همین جیب است.",
      what: "در دوره‌ی قفل تبدیل ممکن نیست.",
      next: h.unlockAt
        ? `تاریخ آزاد شدن: ${date(h.unlockAt)}`
        : "پس از پایان قفل دوباره امتحان کنید.",
    };

  const gross = n * a.priceRial;
  const fee = Math.round((gross * CONVERT_FEE_PCT) / 100);
  const got = to ? (gross - fee) / to.priceRial : 0;

  if (res?.ok)
    return (
      <Page>
        <PageHead title="تبدیل" />
        <Receipt tx={res.tx} heading="تبدیل شد" />
      </Page>
    );
  return (
    <Page>
      <PageHead title="تبدیل دارایی" sub="شرایط تبدیل را پیش از تأیید می‌بینید." back="/home" />
      {step === "form" ? (
        <Sheet>
          <Field label="دارایی مبدأ">
            <select
              className={inputCls}
              value={hid}
              onChange={(e) => {
                setHid(e.target.value);
                setV("");
              }}
            >
              {list.map((x) => {
                const ax = asset(x.assetId);
                return (
                  <option key={x.id} value={x.id}>
                    {ax.short}، {STATE_LABEL[x.state]}: {fa(x.amount, ax.decimals)} {ax.unit}
                  </option>
                );
              })}
            </select>
          </Field>
          {!gate.ok ? (
            <Blocker block={gate} />
          ) : rule ? (
            <Blocker block={rule} />
          ) : (
            <>
              <Field label={`مقدار، تبدیل به ${to?.short}`}>
                <AmountInput
                  value={v}
                  onChange={setV}
                  unit={a.unit}
                  decimals={a.decimals}
                  quick={[{ label: "همه", v: h?.amount ?? 0 }]}
                />
              </Field>
              <Button
                className="w-full"
                disabled={n <= 0 || n > (h?.amount ?? 0)}
                onClick={() => setStep("review")}
              >
                ادامه
              </Button>
            </>
          )}
        </Sheet>
      ) : (
        <Invoice
          title="تأیید تبدیل"
          rows={[
            { k: "می‌دهید", v: `${fa(n, a.decimals)} ${a.unit} ${a.short}` },
            { k: "نرخ", v: `هر ${a.unit} ${rial(a.priceRial)}` },
            { k: `کارمزد (${fa(CONVERT_FEE_PCT, 1)}٪)`, v: rial(fee) },
            { k: "می‌گیرید", v: `${fa(got, to!.decimals)} ${to!.unit} ${to!.short}`, strong: true },
          ]}
          confirm="تأیید تبدیل"
          onConfirm={() => setRes(w.convert(key, hid, to!.id, n))}
          onBack={() => setStep("form")}
        />
      )}
    </Page>
  );
}
