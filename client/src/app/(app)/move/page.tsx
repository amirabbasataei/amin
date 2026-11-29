"use client";
import { useMemo, useState } from "react";
import { AmountInput, Banner, Button, Card, Field, Page, PageHead, Select } from "@/components/ui";
import { Blocker } from "@/features/operations/Blocker";
import { Invoice } from "@/features/operations/Invoice";
import { Receipt } from "@/features/operations/Receipt";
import { HoldingSelect } from "@/features/wallet/HoldingSelect";
import { STATE_LABEL, usePocketName } from "@/features/wallet/selectors";
import { date, fa, parseAmount } from "@/lib/format";
import { asset } from "@/lib/seed";
import { check, newKey, useWallet, type Result } from "@/lib/store";

export default function Move() {
  const w = useWallet();
  const key = useMemo(newKey, []);
  const pName = usePocketName();
  const [hid, setHid] = useState(w.state.holdings[0]?.id ?? "");
  const [to, setTo] = useState("emergency");
  const [v, setV] = useState("");
  const [step, setStep] = useState<"form" | "review">("form");
  const [res, setRes] = useState<Result | null>(null);
  const h = w.state.holdings.find((x) => x.id === hid);
  const a = h ? asset(h.assetId) : asset("rial");
  const n = parseAmount(v);
  const targets = w.state.pockets.filter(
    (p) => p.id !== h?.pocketId && (p.type === "goal" || p.id === "main"),
  );
  const dest = targets.some((p) => p.id === to) ? to : (targets[0]?.id ?? "");
  const avail = h?.amount ?? 0;
  const c = check(w.state, { op: "move", holding: h });

  if (res?.ok)
    return (
      <Page>
        <PageHead title="جابه‌جایی" />
        <Receipt tx={res.tx} heading="جابه‌جا شد" />
      </Page>
    );
  return (
    <Page>
      <PageHead
        title="جابه‌جایی بین جیب‌ها"
        sub="رایگان است و شرایط دارایی تغییر نمی‌کند."
        back="/home"
      />
      {step === "form" ? (
        <Card>
          <Field label="چه چیزی">
            <HoldingSelect
              withPocket
              holdings={w.state.holdings}
              value={hid}
              onChange={(id) => {
                setHid(id);
                setV("");
              }}
            />
          </Field>
          {!c.ok ? (
            <Blocker block={c} />
          ) : (
            <>
              <Field label="به جیب">
                <Select value={dest} onChange={(e) => setTo(e.target.value)}>
                  {targets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="مقدار">
                <AmountInput
                  value={v}
                  onChange={setV}
                  unit={a.unit}
                  decimals={a.decimals}
                  quick={[{ label: "همه", v: avail }]}
                />
              </Field>
              {h?.state === "locked" && h.unlockAt && (
                <Banner>قفل این دارایی تا {date(h.unlockAt)} همراهش می‌ماند.</Banner>
              )}
              {n > avail && (
                <p className="mb-2 text-[13px] text-bad">بیشتر از موجودی این ردیف است.</p>
              )}
              <Button
                className="w-full"
                disabled={n <= 0 || n > avail}
                onClick={() => setStep("review")}
              >
                ادامه
              </Button>
            </>
          )}
        </Card>
      ) : (
        <Invoice
          title="تأیید جابه‌جایی"
          rows={[
            { k: "مقدار", v: `${fa(n, a.decimals)} ${a.unit}`, strong: true },
            { k: "دارایی", v: a.short },
            { k: "از", v: pName(h!.pocketId) },
            { k: "به", v: pName(dest) },
            { k: "وضعیت پس از انتقال", v: STATE_LABEL[h!.state] },
            { k: "کارمزد", v: "رایگان" },
          ]}
          confirm="تأیید جابه‌جایی"
          onConfirm={() => setRes(w.move(key, hid, dest, n))}
          onBack={() => setStep("form")}
        />
      )}
    </Page>
  );
}
