"use client";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import {
  AmountInput,
  Button,
  Card,
  Empty,
  Field,
  LinkButton,
  Page,
  PageHead,
} from "@/components/ui";
import { Blocker } from "@/features/operations/Blocker";
import { Invoice } from "@/features/operations/Invoice";
import { Receipt } from "@/features/operations/Receipt";
import { SourcePicker } from "@/features/wallet/SourcePicker";
import { useDefaultSource } from "@/features/wallet/use-default-source";
import { date, fa, parseAmount, rial } from "@/lib/format";
import { CONVERT_FEE_PCT, asset } from "@/lib/seed";
import { check, isPocketLocked, newKey, useWallet, type Result } from "@/lib/store";
import { useQueryParam } from "@/lib/use-query-param";

export default function PocketMove() {
  const { id } = useParams<{ id: string }>();
  const mode = useQueryParam("mode") === "out" ? "out" : "in";
  const w = useWallet();
  const key = useMemo(newKey, []);
  const [source, setSource] = useDefaultSource();
  const [v, setV] = useState("");
  const [step, setStep] = useState<"form" | "review">("form");
  const [res, setRes] = useState<Result | null>(null);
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
  const fundAsset = fundHolding
    ? asset(fundHolding.assetId)
    : p.id === "fgold"
      ? asset("fund-gold")
      : p.id === "ffixed"
        ? asset("fund-fixed")
        : p.id === "finfl"
          ? asset("fund-infl")
          : null;
  const isFund = !!fundAsset;
  const n = parseAmount(v);
  const title = `${mode === "in" ? "واریز به" : "برداشت از"} ${p.name}`;
  const locked = isPocketLocked(w.state, p.id);

  const outHolding = isFund
    ? fundHolding
    : w.state.holdings.find(
        (h) => h.pocketId === p.id && h.assetId === "rial" && h.state === "free",
      );
  const from = mode === "in" ? w.state.holdings.find((h) => h.id === source) : outHolding;
  const unit = mode === "out" && isFund ? fundAsset!.unit : "ریال";
  const dec = mode === "out" && isFund ? 0 : 0;
  const avail = from?.amount ?? 0;
  const gross = mode === "out" && isFund ? n * fundAsset!.priceRial : n;
  const fee = isFund ? Math.round((gross * CONVERT_FEE_PCT) / 100) : 0;
  const c = check(w.state, { op: "move", holding: from, amountRial: gross });

  if (res?.ok)
    return (
      <Page>
        <PageHead title={title} />
        <Receipt tx={res.tx} heading="انجام شد" note={res.tx.calc} />
      </Page>
    );
  if (mode === "out" && locked)
    return (
      <Page>
        <PageHead title={title} back={`/pockets/${p.id}`} />
        <Blocker
          block={{
            ok: false,
            kind: "rule",
            title: "این جیب قفل است",
            where: "پول شما امن در همین جیب است.",
            what: `این جیب را تا ${date(p.lockedUntil!)} قفل کرده‌اید.`,
            next: "بعد از این تاریخ برداشت آزاد می‌شود. واریز همچنان ممکن است.",
          }}
        />
      </Page>
    );

  const confirm = () => {
    if (isFund)
      setRes(
        mode === "in"
          ? w.convert(key, source, fundAsset!.id, n, p.id)
          : w.convert(key, outHolding!.id, "rial", n, "main"),
      );
    else
      setRes(mode === "in" ? w.move(key, source, p.id, n) : w.move(key, outHolding!.id, "main", n));
  };

  return (
    <Page>
      <PageHead
        title={title}
        sub={
          isFund
            ? mode === "in"
              ? `با ریال، واحد ${p.name} خریده می‌شود.`
              : "واحدها ابطال می‌شوند و ریالش به کیف اصلی می‌آید."
            : mode === "in"
              ? "از کیف اصلی یا جیب دیگر."
              : "به کیف اصلی برمی‌گردد."
        }
        back={`/pockets/${p.id}`}
      />
      {step === "form" ? (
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
            decimals={dec}
            quick={avail > 0 ? [{ label: "همه", v: avail }] : undefined}
          />
          <p className="mb-4 text-center text-sm text-muted">
            قابل استفاده: {fa(avail)} {unit}
            {isFund && n > 0 && (
              <>
                <br />
                {mode === "in"
                  ? `حدود ${fa((n - fee) / fundAsset!.priceRial)} واحد`
                  : `حدود ${rial(gross - fee)}`}
              </>
            )}
          </p>
          <Button
            className="w-full"
            disabled={n <= 0 || n > avail}
            onClick={() => setStep("review")}
          >
            ادامه
          </Button>
        </Card>
      ) : !c.ok ? (
        <Blocker block={c} onBack={() => setStep("form")} />
      ) : (
        <Invoice
          title="پیش از تأیید"
          rows={[
            { k: "مبلغ", v: `${fa(n)} ${unit}`, strong: true },
            ...(isFund
              ? [
                  { k: "ارزش هر واحد (نمونه)", v: rial(fundAsset!.priceRial) },
                  { k: `کارمزد (${fa(CONVERT_FEE_PCT, 1)}٪)`, v: rial(fee) },
                ]
              : [{ k: "کارمزد", v: "رایگان" }]),
            { k: "به", v: mode === "in" ? p.name : "کیف اصلی" },
          ]}
          confirm="تأیید"
          onConfirm={confirm}
          onBack={() => setStep("form")}
        />
      )}
    </Page>
  );
}
