"use client";
import { useState } from "react";
import { AmountInput, Banner, Button, Card, Field, Select } from "@/components/ui";
import { Blocker } from "@/features/operations/Blocker";
import { OperationFlow } from "@/features/operations/OperationFlow";
import { useOperation } from "@/features/operations/use-operation";
import { HoldingSelect } from "@/features/wallet/HoldingSelect";
import { STATE_LABEL, usePocketName } from "@/features/wallet/selectors";
import { demoMinor, demoNumber } from "@/lib/demo-amount";
import { date, fa } from "@/lib/format";
import { asset } from "@/lib/seed";
import { check, problemOf, useDemoStore } from "@/lib/store";

export default function Move() {
  const w = useDemoStore();
  const op = useOperation();
  const pName = usePocketName();
  const [hid, setHid] = useState(w.state.holdings[0]?.id ?? "");
  const [to, setTo] = useState("emergency");
  const [v, setV] = useState("");
  const h = w.state.holdings.find((x) => x.id === hid);
  const a = h ? asset(h.assetId) : asset("rial");
  const n = demoNumber(v, a.decimals);
  const targets = w.state.pockets.filter(
    (p) => p.id !== h?.pocketId && (p.type === "goal" || p.id === "main"),
  );
  const dest = targets.some((p) => p.id === to) ? to : (targets[0]?.id ?? "");
  const avail = h?.amount ?? 0;
  const problem = problemOf(check(w.state, { op: "move", holding: h }));

  return (
    <OperationFlow
      op={op}
      head={{
        title: "جابه‌جایی بین جیب‌ها",
        sub: "رایگان است و شرایط دارایی تغییر نمی‌کند.",
        back: "/home",
      }}
      doneTitle="جابه‌جایی"
      form={() => (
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
          {problem ? (
            <Blocker problem={problem} />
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
                  quick={[{ label: "همه", v: demoMinor(avail, a.decimals) }]}
                />
              </Field>
              {h?.state === "locked" && h.unlockAt && (
                <Banner>قفل این دارایی تا {date(h.unlockAt)} همراهش می‌ماند.</Banner>
              )}
              {n > avail && (
                <p className="mb-2 text-[13px] text-bad">بیشتر از موجودی این ردیف است.</p>
              )}
              <Button className="w-full" disabled={n <= 0 || n > avail} onClick={op.toReview}>
                ادامه
              </Button>
            </>
          )}
        </Card>
      )}
      invoice={() => ({
        title: "تأیید جابه‌جایی",
        rows: [
          { k: "مقدار", v: `${fa(n, a.decimals)} ${a.unit}`, strong: true },
          { k: "دارایی", v: a.short },
          { k: "از", v: pName(h?.pocketId ?? "") },
          { k: "به", v: pName(dest) },
          { k: "وضعیت پس از انتقال", v: STATE_LABEL[h?.state ?? "free"] },
          { k: "کارمزد", v: "رایگان" },
        ],
        confirm: "تأیید جابه‌جایی",
        submit: (key) => w.move(key, hid, dest, n),
      })}
      done={() => ({ heading: "جابه‌جا شد" })}
    />
  );
}
