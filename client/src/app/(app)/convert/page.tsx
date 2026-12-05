"use client";
import { useState } from "react";
import { AmountInput, Button, Card, Field } from "@/components/ui";
import { Blocker } from "@/features/operations/Blocker";
import { OperationFlow } from "@/features/operations/OperationFlow";
import { useOperation } from "@/features/operations/use-operation";
import { HoldingSelect } from "@/features/wallet/HoldingSelect";
import { demoMinor, demoNumber } from "@/lib/demo-amount";
import { fa, rial } from "@/lib/format";
import { CONVERT_FEE_PCT, asset } from "@/lib/seed";
import { check, problemOf, useDemoStore } from "@/lib/store";

export default function Convert() {
  const w = useDemoStore();
  const op = useOperation();
  const list = w.state.holdings.filter((h) => asset(h.assetId).kind !== "qatreh");
  const [hid, setHid] = useState(
    list.find((h) => h.assetId === "amn-solar")?.id ?? list[0]?.id ?? "",
  );
  const [v, setV] = useState("");
  const h = list.find((x) => x.id === hid);
  const a = h ? asset(h.assetId) : asset("rial");
  const toId = a.rules.convertTo[0];
  const to = toId ? asset(toId) : null;
  const n = demoNumber(v, a.decimals);
  const problem = problemOf(check(w.state, { op: "convert", holding: h }));

  const gross = n * a.priceRial;
  const fee = Math.round((gross * CONVERT_FEE_PCT) / 100);
  const got = to ? (gross - fee) / to.priceRial : 0;

  return (
    <OperationFlow
      op={op}
      head={{ title: "تبدیل دارایی", sub: "شرایط تبدیل را پیش از تأیید می‌بینید.", back: "/home" }}
      doneTitle="تبدیل"
      form={() => (
        <Card>
          <Field label="دارایی مبدأ">
            <HoldingSelect
              holdings={list}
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
              <Field label={`مقدار، تبدیل به ${to?.short}`}>
                <AmountInput
                  value={v}
                  onChange={setV}
                  unit={a.unit}
                  decimals={a.decimals}
                  quick={[{ label: "همه", v: demoMinor(h?.amount ?? 0, a.decimals) }]}
                />
              </Field>
              <Button
                className="w-full"
                disabled={n <= 0 || n > (h?.amount ?? 0)}
                onClick={op.toReview}
              >
                ادامه
              </Button>
            </>
          )}
        </Card>
      )}
      invoice={() => ({
        title: "تأیید تبدیل",
        rows: [
          { k: "می‌دهید", v: `${fa(n, a.decimals)} ${a.unit} ${a.short}` },
          { k: "نرخ", v: `هر ${a.unit} ${rial(a.priceRial)}` },
          { k: `کارمزد (${fa(CONVERT_FEE_PCT, 1)}٪)`, v: rial(fee) },
          {
            k: "می‌گیرید",
            v: to ? `${fa(got, to.decimals)} ${to.unit} ${to.short}` : "",
            strong: true,
          },
        ],
        confirm: "تأیید تبدیل",
        submit: (key) => w.convert(key, hid, toId ?? "", n),
      })}
      done={() => ({ heading: "تبدیل شد" })}
    />
  );
}
