"use client";
import { useMemo, useState, type CSSProperties } from "react";
import { Mark } from "@/components/Logo";
import {
  AmountInput,
  Blocker,
  Button,
  Field,
  Invoice,
  Page,
  PageHead,
  Section,
  Sheet,
  SourcePicker,
  Success,
  inputCls,
  useDefaultSource,
} from "@/components/ui";
import { check, newKey, useWallet, type Result } from "@/lib/store";
import { asset } from "@/lib/seed";
import { POCKET_COLORS, fa, parseAmount } from "@/lib/format";

function GiftCard({
  value,
  unit,
  to,
  message,
  color,
  code,
}: {
  value: string;
  unit: string;
  to: string;
  message: string;
  color: string;
  code?: string;
}) {
  const c = POCKET_COLORS[color];
  return (
    <div
      className="pcard pcard-shine flex min-h-52 flex-col justify-between rounded-[28px] p-6"
      style={
        {
          background: `linear-gradient(135deg, ${c.from}, ${c.to})`,
          "--shadow": c.from,
        } as CSSProperties
      }
    >
      <div className="relative flex items-center justify-between">
        <span className="text-lg font-black">کارت هدیه‌ی امین</span>
        <Mark size={34} light />
      </div>
      <div className="relative">
        <p className="text-[34px] font-black leading-tight">
          {value} <span className="text-base font-medium">{unit}</span>
        </p>
        <p className="truncate text-sm text-white/85">
          {to ? `برای ${to}` : "برای…"}
          {message ? `؛ ${message}` : ""}
        </p>
        {code && (
          <p className="mt-1 font-bold tracking-wider" dir="ltr">
            {code}
          </p>
        )}
      </div>
    </div>
  );
}

export default function Gift() {
  const w = useWallet();
  const key = useMemo(newKey, []);
  const [tab, setTab] = useState<"send" | "redeem">("send");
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
      <div className="mb-5 grid grid-cols-2 gap-1 rounded-full bg-lapis-soft p-1" role="tablist">
        {(
          [
            ["send", "فرستادن"],
            ["redeem", "دریافت با کد"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`min-h-10 rounded-full text-sm font-bold ${tab === k ? "bg-white text-lapis-deep" : "text-lapis-deep/70"}`}
          >
            {l}
          </button>
        ))}
      </div>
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
          <Sheet>
            <Field label="کد کارت هدیه">
              <input
                className={inputCls}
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
          </Sheet>
        )
      ) : step === "form" ? (
        <>
          <GiftCard value={v || "۰"} unit={a.unit} to={to} message={message} color={color} />
          <Sheet className="mt-4">
            <div className="mb-3 flex justify-center gap-2">
              {(["rial", "gold"] as const).map((k) => (
                <button
                  key={k}
                  aria-pressed={kind === k}
                  onClick={() => {
                    setKind(k);
                    setV("");
                  }}
                  className={`press rounded-full px-5 py-1.5 text-sm font-bold ${kind === k ? "pop bg-lapis text-white" : "bg-white"}`}
                >
                  {k === "rial" ? "ریال" : "طلا"}
                </button>
              ))}
            </div>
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
              <div className="mb-4">
                <span className="mb-1.5 block text-sm font-semibold">پرداخت از</span>
                <SourcePicker value={source} onChange={setSource} />
              </div>
            )}
            <Field label="برای چه کسی">
              <input
                className={inputCls}
                value={to}
                onChange={(e) => setTo(e.target.value)}
                placeholder="مثلاً مریم"
              />
            </Field>
            <Field label="پیام (اختیاری)">
              <input
                className={inputCls}
                maxLength={50}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="نوروزت مبارک"
              />
            </Field>
            <div className="mb-5 flex flex-wrap gap-3">
              {Object.entries(POCKET_COLORS).map(([k, x]) => (
                <button
                  key={k}
                  aria-label={x.name}
                  aria-pressed={color === k}
                  onClick={() => setColor(k)}
                  className={`press size-9 rounded-full ${color === k ? "pop ring-2 ring-ink ring-offset-2" : ""}`}
                  style={{ background: `linear-gradient(135deg, ${x.from}, ${x.to})` }}
                />
              ))}
            </div>
            <Button
              className="w-full"
              disabled={n <= 0 || !to.trim()}
              onClick={() => setStep("review")}
            >
              ادامه
            </Button>
          </Sheet>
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
    </Page>
  );
}
