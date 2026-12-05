"use client";
import { useParams } from "next/navigation";
import { useState } from "react";
import { AmountInput, Button, Card, Empty, Field, LinkButton, Page } from "@/components/ui";
import { OperationFlow } from "@/features/operations/OperationFlow";
import { useOperation } from "@/features/operations/use-operation";
import { SourcePicker } from "@/features/wallet/SourcePicker";
import { useDefaultSource } from "@/features/wallet/use-default-source";
import { demoMinor, demoNumber } from "@/lib/demo-amount";
import { fa, rial } from "@/lib/format";
import { CONVERT_FEE_PCT, asset } from "@/lib/seed";
import { check, lockedUntilOf, problemOf, useDemoStore } from "@/lib/store";
import { useQueryParam } from "@/lib/use-query-param";

const FUND_OF_POCKET: Record<string, string> = {
  fgold: "fund-gold",
  ffixed: "fund-fixed",
  finfl: "fund-infl",
};

export default function PocketMove() {
  const { id } = useParams<{ id: string }>();
  const mode = useQueryParam("mode") === "out" ? "out" : "in";
  const w = useDemoStore();
  const op = useOperation();
  const [source, setSource] = useDefaultSource();
  const [v, setV] = useState("");
  const p = w.state.pockets.find((x) => x.id === id);
  if (!p)
    return (
      <Page>
        <Empty
          title="این جیب پیدا نشد."
          action={<LinkButton href="/pockets">همه‌ی جیب‌ها</LinkButton>}
        />
      </Page>
    );
  const fundHolding = w.state.holdings.find(
    (h) => h.pocketId === p.id && asset(h.assetId).kind === "fund",
  );
  const fundId = fundHolding?.assetId ?? FUND_OF_POCKET[p.id];
  const fundAsset = fundId ? asset(fundId) : null;
  const n = demoNumber(v);
  const title = `${mode === "in" ? "واریز به" : "برداشت از"} ${p.name}`;
  const lockedUntil = mode === "out" ? lockedUntilOf(w.state, p.id) : undefined;

  const outHolding = fundAsset
    ? fundHolding
    : w.state.holdings.find(
        (h) => h.pocketId === p.id && h.assetId === "rial" && h.state === "free",
      );
  const from = mode === "in" ? w.state.holdings.find((h) => h.id === source) : outHolding;
  const unit = mode === "out" && fundAsset ? fundAsset.unit : "ریال";
  const avail = from?.amount ?? 0;
  const gross = mode === "out" && fundAsset ? n * fundAsset.priceRial : n;
  const fee = fundAsset ? Math.round((gross * CONVERT_FEE_PCT) / 100) : 0;
  const c = check(w.state, { op: "move", holding: from, amountRial: gross });

  const submit = (key: string) => {
    if (fundAsset)
      return mode === "in"
        ? w.convert(key, source, fundAsset.id, n, p.id)
        : w.convert(key, outHolding?.id ?? "", "rial", n, "main");
    return mode === "in"
      ? w.move(key, source, p.id, n)
      : w.move(key, outHolding?.id ?? "", "main", n);
  };

  return (
    <OperationFlow
      op={op}
      head={{
        title,
        // A locked pocket shows only the explanation, as before.
        sub: lockedUntil
          ? undefined
          : fundAsset
            ? mode === "in"
              ? `با ریال، واحد ${p.name} خریده می‌شود.`
              : "واحدها ابطال می‌شوند و ریالش به کیف اصلی می‌آید."
            : mode === "in"
              ? "از کیف اصلی یا جیب دیگر."
              : "به کیف اصلی برمی‌گردد.",
        back: `/pockets/${p.id}`,
      }}
      gate={lockedUntil ? { code: "POCKET_LOCKED", params: { until: lockedUntil } } : null}
      problem={problemOf(c)}
      form={() => (
        <Card>
          {mode === "in" && (
            <Field group label="از">
              <SourcePicker value={source} onChange={setSource} />
            </Field>
          )}
          <AmountInput
            value={v}
            onChange={setV}
            unit={unit}
            decimals={0}
            quick={avail > 0 ? [{ label: "همه", v: demoMinor(avail) }] : undefined}
          />
          <p className="mb-4 text-center text-sm text-muted">
            قابل استفاده: {fa(avail)} {unit}
            {fundAsset && n > 0 && (
              <>
                <br />
                {mode === "in"
                  ? `حدود ${fa((n - fee) / fundAsset.priceRial)} واحد`
                  : `حدود ${rial(gross - fee)}`}
              </>
            )}
          </p>
          <Button className="w-full" disabled={n <= 0 || n > avail} onClick={op.toReview}>
            ادامه
          </Button>
        </Card>
      )}
      invoice={() => ({
        title: "پیش از تأیید",
        rows: [
          { k: "مبلغ", v: `${fa(n)} ${unit}`, strong: true },
          ...(fundAsset
            ? [
                { k: "ارزش هر واحد (نمونه)", v: rial(fundAsset.priceRial) },
                { k: `کارمزد (${fa(CONVERT_FEE_PCT, 1)}٪)`, v: rial(fee) },
              ]
            : [{ k: "کارمزد", v: "رایگان" }]),
          { k: "به", v: mode === "in" ? p.name : "کیف اصلی" },
        ],
        confirm: "تأیید",
        submit,
      })}
      done={(tx) => ({ heading: "انجام شد", note: tx.calc })}
    />
  );
}
