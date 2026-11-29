"use client";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AmountInput, Button, Card, Field, Page, PageHead, Select } from "@/components/ui";
import { ASSET_GROUPS, type AssetKey } from "@/features/assets/AssetCard";
import { Blocker } from "@/features/operations/Blocker";
import { Invoice } from "@/features/operations/Invoice";
import { Receipt } from "@/features/operations/Receipt";
import { SourcePicker } from "@/features/wallet/SourcePicker";
import { useDefaultSource } from "@/features/wallet/use-default-source";
import { fa, parseAmount, rial } from "@/lib/format";
import { CONVERT_FEE_PCT, asset } from "@/lib/seed";
import { ASSETS, check, newKey, useWallet, type Result } from "@/lib/store";
import { useQueryParam } from "@/lib/use-query-param";

type Mode = "buy" | "sell" | "convert";
const titles: Record<Mode, (l: string) => string> = {
  buy: (l) => `واریز ${l}`,
  sell: (l) => `برداشت ${l}`,
  convert: (l) => `تبدیل ${l}`,
};
const subs: Record<Mode, string> = {
  buy: "با ریال کیف خریده می‌شود.",
  sell: "به ریال فروخته می‌شود و در کیف اصلی می‌نشیند.",
  convert: "به دارایی دیگری تبدیل می‌شود.",
};

export default function Trade() {
  const { id } = useParams<{ id: AssetKey }>();
  const mode = (useQueryParam("mode") ?? "buy") as Mode;
  const w = useWallet();
  const key = useMemo(newKey, []);
  const group = ASSET_GROUPS.find((g) => g.key === id)!;
  const ofKind = ASSETS.filter((a) => a.kind === id && a.status === "live");
  const [coin, setCoin] = useState(ofKind[0]?.id ?? "rial");
  const [source, setSource] = useDefaultSource();
  const [v, setV] = useState("");
  const [step, setStep] = useState<"form" | "review">("form");
  const [res, setRes] = useState<Result | null>(null);
  const a = asset(coin);
  const targets = a.rules.convertTo.map(asset).filter((x) => x.id !== a.id);
  const [to, setTo] = useState("");
  useEffect(() => {
    if (!targets.some((x) => x.id === to)) setTo(targets[0]?.id ?? "");
  }, [coin, targets, to]);
  const n = parseAmount(v);

  const buying = mode === "buy";
  const fromHolding =
    buying || id === "rial"
      ? w.state.holdings.find((h) => h.id === source)
      : w.state.holdings.find(
          (h) => h.pocketId === "main" && h.assetId === coin && h.state === "free",
        );
  const fromAsset = buying || id === "rial" ? asset("rial") : a;
  const toAsset = buying ? a : mode === "sell" ? asset("rial") : asset(to || "rial");
  const gross = n * fromAsset.priceRial;
  const fee = Math.round((gross * CONVERT_FEE_PCT) / 100);
  const got = toAsset.priceRial ? (gross - fee) / toAsset.priceRial : 0;
  const avail = fromHolding?.amount ?? 0;
  const c = check(w.state, {
    op: "convert",
    holding: fromHolding,
    amountRial: gross,
    available: avail * fromAsset.priceRial,
  });

  if (res?.ok)
    return (
      <Page>
        <PageHead title={titles[mode](group.label)} />
        <Receipt tx={res.tx} heading="انجام شد" note={res.tx.calc} />
      </Page>
    );
  return (
    <Page>
      <PageHead title={titles[mode](group.label)} sub={subs[mode]} back={`/assets/${id}`} />
      {step === "form" ? (
        <Card>
          {id === "crypto" && (
            <Field label="کدام رمزارز">
              <Select
                value={coin}
                onChange={(e) => {
                  setCoin(e.target.value);
                  setV("");
                }}
              >
                {ofKind.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} ({x.short})
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {(buying || id === "rial") && (
            <Field group label="پرداخت از">
              <SourcePicker value={source} onChange={setSource} />
            </Field>
          )}
          {mode === "convert" && (
            <Field label="تبدیل به">
              <Select value={to} onChange={(e) => setTo(e.target.value)}>
                {targets.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <div className="mb-2">
            <AmountInput
              value={v}
              onChange={setV}
              unit={fromAsset.unit}
              decimals={fromAsset.decimals}
              quick={avail > 0 ? [{ label: "همه", v: avail }] : undefined}
            />
          </div>
          <p className="mb-4 text-center text-sm text-muted">
            موجودی: {fa(avail, fromAsset.decimals)} {fromAsset.unit}
            {n > 0 && (
              <>
                <br />
                دریافت می‌کنید:{" "}
                <b className="text-ink">
                  {fa(got, toAsset.decimals)} {toAsset.unit}
                </b>
              </>
            )}
          </p>
          <Button
            className="w-full"
            disabled={n <= 0 || n > avail || !toAsset}
            onClick={() => setStep("review")}
          >
            ادامه
          </Button>
          {n > avail && (
            <p className="mt-2 text-center text-[13px] text-bad">بیشتر از موجودی است.</p>
          )}
        </Card>
      ) : !c.ok ? (
        <Blocker block={c} onBack={() => setStep("form")} />
      ) : (
        <Invoice
          title="پیش از تأیید"
          rows={[
            { k: "می‌دهید", v: `${fa(n, fromAsset.decimals)} ${fromAsset.unit}` },
            {
              k: "نرخ",
              v:
                fromAsset.kind === "rial"
                  ? `هر ${toAsset.unit} ${rial(toAsset.priceRial)}`
                  : `هر ${fromAsset.unit} ${rial(fromAsset.priceRial)}`,
            },
            { k: `کارمزد (${fa(CONVERT_FEE_PCT, 1)}٪)`, v: rial(fee) },
            { k: "می‌گیرید", v: `${fa(got, toAsset.decimals)} ${toAsset.unit}`, strong: true },
          ]}
          terms={["نرخ‌ها نمونه‌اند."]}
          confirm="تأیید"
          onConfirm={() => setRes(w.convert(key, fromHolding!.id, toAsset.id, n, "main"))}
          onBack={() => setStep("form")}
        />
      )}
    </Page>
  );
}
