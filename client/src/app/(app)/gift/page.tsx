"use client";
import { useMemo, useState } from "react";
import {
  AmountInput,
  Button,
  Card,
  ChipGroup,
  Field,
  Page,
  PageHead,
  Section,
  SegmentedControl,
  SegmentedPanel,
  Success,
  SwatchPicker,
  TextInput,
} from "@/components/ui";
import { GiftCard } from "@/features/gift/GiftCard";
import { Blocker } from "@/features/operations/Blocker";
import { Invoice } from "@/features/operations/Invoice";
import { SourcePicker } from "@/features/wallet/SourcePicker";
import { useDefaultSource } from "@/features/wallet/use-default-source";
import { fa, parseAmount } from "@/lib/format";
import { POCKET_COLORS } from "@/lib/pocket-colors";
import { asset } from "@/lib/seed";
import { check, newKey, useWallet, type Result } from "@/lib/store";

type Tab = "send" | "redeem";
const TABS = [
  ["send", "فرستادن"],
  ["redeem", "دریافت با کد"],
] as const;
const KINDS = [
  { value: "rial", label: "ریال" },
  { value: "gold", label: "طلا" },
] as const;

export default function Gift() {
  const w = useWallet();
  const key = useMemo(newKey, []);
  const [tab, setTab] = useState<Tab>("send");
  const [kind, setKind] = useState<"rial" | "gold">("rial");
  const [v, setV] = useState("");
  const [to, setTo] = useState("");
  const [message, setMessage] = useState("");
  const [color, setColor] = useState("anar");
  const [source, setSource] = useDefaultSource();
  const [step, setStep] = useState<"form" | "review">("form");
  const [res, setRes] = useState<Result | null>(null);
  const [code, setCode] = useState("");
  const [redeem, setRedeem] = useState<Result | null>(null);
  const [copied, setCopied] = useState(false);
  const a = asset(kind);
  const n = parseAmount(v);
  const goldH = w.state.holdings.find((h) => h.assetId === "gold" && h.state === "free");
  const h = kind === "gold" ? goldH : w.state.holdings.find((x) => x.id === source);
  const c = check(w.state, {
    op: "gift",
    asset: a,
    amountRial: n * a.priceRial,
    holding: h,
    available: (h?.amount ?? 0) * a.priceRial,
  });
  const sent = res?.ok ? w.state.gifts.find((g) => g.id === key) : undefined;

  if (sent)
    return (
      <Page>
        <PageHead title="کارت هدیه آماده است" back="/home" />
        <GiftCard
          value={fa(sent.amount, a.decimals)}
          unit={a.unit}
          to={sent.to}
          message={sent.message}
          color={sent.color}
          code={sent.code}
        />
        <p className="mt-3 text-center text-muted">
          این کد را برای {sent.to} بفرستید. گیرنده با ساختن حساب امین آن را دریافت می‌کند.
        </p>
        <Button
          className="mt-4 w-full"
          onClick={() => {
            try {
              navigator.clipboard?.writeText(sent.code);
            } catch {}
            setCopied(true);
          }}
        >
          {copied ? "کد کپی شد" : "کپی کد"}
        </Button>
      </Page>
    );
  return (
    <Page>
      <PageHead title="کارت هدیه" back="/home" />
      <SegmentedControl
        id="gift-tab"
        label="کارت هدیه"
        shape="pill"
        className="mb-5"
        options={TABS}
        value={tab}
        onChange={setTab}
      />
      <SegmentedPanel id="gift-tab" value={tab}>
        {tab === "redeem" ? (
          redeem?.ok ? (
            <div className="text-center">
              <Success />
              <h2 className="mt-3 text-2xl font-extrabold">هدیه دریافت شد</h2>
              <p className="text-lapis">
                {fa(redeem.tx.amount, asset(redeem.tx.assetId).decimals)}{" "}
                {asset(redeem.tx.assetId).unit}
              </p>
            </div>
          ) : (
            <Card>
              <Field label="کد کارت هدیه">
                <TextInput
                  dir="ltr"
                  placeholder="AMN-XXXX-XXXX"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </Field>
              {redeem && !redeem.ok && <p className="mb-2 text-sm text-bad">{redeem.message}</p>}
              <Button
                className="w-full"
                disabled={!code.trim()}
                onClick={() => setRedeem(w.redeemGift(code))}
              >
                دریافت هدیه
              </Button>
            </Card>
          )
        ) : step === "form" ? (
          <>
            <GiftCard value={v || "۰"} unit={a.unit} to={to} message={message} color={color} />
            <Card className="mt-4">
              <ChipGroup
                label="نوع هدیه"
                className="mb-3 justify-center"
                size="lg"
                options={KINDS}
                selected={[kind]}
                onToggle={(k) => {
                  setKind(k);
                  setV("");
                }}
              />
              <div className="mb-3">
                <AmountInput
                  value={v}
                  onChange={setV}
                  unit={a.unit}
                  decimals={a.decimals}
                  quick={
                    kind === "rial"
                      ? [
                          { label: "۵ میلیون", v: 5e6 },
                          { label: "۲۰ میلیون", v: 2e7 },
                        ]
                      : [
                          { label: "۰٫۱ گرم", v: 0.1 },
                          { label: "۰٫۵ گرم", v: 0.5 },
                        ]
                  }
                />
              </div>
              {kind === "rial" && (
                <Field group label="پرداخت از">
                  <SourcePicker value={source} onChange={setSource} />
                </Field>
              )}
              <Field label="برای چه کسی">
                <TextInput
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  placeholder="مثلاً مریم"
                />
              </Field>
              <Field label="پیام (اختیاری)">
                <TextInput
                  maxLength={50}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="نوروزت مبارک"
                />
              </Field>
              <div className="mb-5" role="group" aria-label="رنگ کارت">
                <SwatchPicker colors={POCKET_COLORS} value={color} onChange={setColor} size="sm" />
              </div>
              <Button
                className="w-full"
                disabled={n <= 0 || !to.trim()}
                onClick={() => setStep("review")}
              >
                ادامه
              </Button>
            </Card>
          </>
        ) : !c.ok ? (
          <Blocker block={c} onBack={() => setStep("form")} />
        ) : (
          <Invoice
            title="تأیید کارت هدیه"
            rows={[
              { k: "مبلغ", v: `${fa(n, a.decimals)} ${a.unit}`, strong: true },
              { k: "برای", v: to },
              { k: "کارمزد", v: "رایگان" },
            ]}
            terms={["تا زمانی که گیرنده کد را ثبت نکند، این مبلغ از حساب شما کم شده می‌ماند."]}
            confirm="ساختن کارت"
            onConfirm={() =>
              setRes(
                w.sendGift(key, {
                  amount: n,
                  assetId: kind,
                  to: to.trim(),
                  message: message.trim(),
                  color,
                  holdingId: h!.id,
                }),
              )
            }
            onBack={() => setStep("form")}
          />
        )}
        {tab === "send" && step === "form" && w.state.gifts.length > 0 && (
          <Section title="کارت‌های فرستاده‌شده" className="mt-6">
            {w.state.gifts.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between border-b border-line py-2.5"
              >
                <span>
                  <b>{g.to}</b>
                  <span className="ms-2 text-sm text-muted" dir="ltr">
                    {g.code}
                  </span>
                </span>
                <span className="text-sm">{g.redeemed ? "دریافت شد" : "در انتظار"}</span>
              </div>
            ))}
          </Section>
        )}
      </SegmentedPanel>
    </Page>
  );
}
