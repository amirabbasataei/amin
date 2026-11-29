"use client";
import { useMemo, useState } from "react";
import {
  AmountInput,
  Banner,
  Button,
  Field,
  Pill,
  Section,
  Sheet,
  inputCls,
} from "@/components/ui";
import { newKey, useWallet } from "@/lib/store";
import { PLANS } from "@/lib/seed";
import { date, fa, parseAmount, rial } from "@/lib/format";

const Toggle = ({ on, set, label }: { on: boolean; set: (b: boolean) => void; label: string }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    onClick={() => set(!on)}
    className={`relative h-8 w-14 shrink-0 rounded-full transition-colors duration-300 ${on ? "bg-lapis" : "bg-line"}`}
  >
    <span
      className="absolute top-1 size-6 rounded-full bg-white shadow transition-all duration-300"
      style={{ insetInlineStart: on ? 28 : 4 }}
    />
  </button>
);

const steps = [
  [10_000, "۱۰ هزار"],
  [100_000, "۱۰۰ هزار"],
  [1_000_000, "۱ میلیون"],
] as const;

export default function AutoSettings() {
  const w = useWallet();
  const s = w.state;
  const key = useMemo(newKey, []);
  const targets = s.pockets.filter((p) => p.type === "goal");
  const [adding, setAdding] = useState<null | "pocket" | "payment">(null);
  const [amount, setAmount] = useState("");
  const [every, setEvery] = useState<"week" | "month">("month");
  const [dest, setDest] = useState("emergency");
  const [plan, setPlan] = useState(PLANS[0].id);
  const [msg, setMsg] = useState("");
  const claim = s.holdings.find((h) => h.state === "claimable" && h.assetId === "rial");
  const pName = (id: string) => s.pockets.find((p) => p.id === id)?.name ?? "";
  const totalPct = s.split.parts.reduce((a, x) => a + x.pct, 0);
  const setPct = (id: string, pct: number) => {
    const parts = s.split.parts.some((x) => x.pocketId === id)
      ? s.split.parts.map((x) => (x.pocketId === id ? { ...x, pct } : x))
      : [...s.split.parts, { pocketId: id, pct }];
    const others = parts.filter((x) => x.pocketId !== id).reduce((a, x) => a + x.pct, 0);
    if (pct + others <= 100) w.setSplit({ ...s.split, parts });
  };
  const list = s.schedules;

  return (
    <div>
      {msg && <Banner tone="info">{msg}</Banner>}

      <Section>
        <Sheet>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-extrabold">گرد کردن پرداخت‌ها</h2>
              <p className="text-sm text-muted">باقی‌مانده‌ی هر پرداخت به پس‌انداز می‌رود.</p>
            </div>
            <Toggle label="گرد کردن" on={s.roundUp.on} set={(on) => w.setRoundUp({ on })} />
          </div>
          {s.roundUp.on && (
            <div className="sheet-in mt-4">
              <p className="mb-2 text-sm font-semibold">گرد کردن تا ضریب</p>
              <div className="mb-4 flex flex-wrap gap-2">
                {steps.map(([v, l]) => (
                  <button
                    key={v}
                    aria-pressed={s.roundUp.step === v}
                    onClick={() => w.setRoundUp({ step: v })}
                    className={`press rounded-full px-4 py-1.5 text-sm font-semibold ${s.roundUp.step === v ? "pop bg-lapis text-white" : "bg-white"}`}
                  >
                    {l} ریال
                  </button>
                ))}
              </div>
              <Field label="ریخته شود در">
                <select
                  className={inputCls}
                  value={s.roundUp.pocketId}
                  onChange={(e) => w.setRoundUp({ pocketId: e.target.value })}
                >
                  {targets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              <p className="text-[13px] text-muted">
                مثال: پرداخت {rial(s.roundUp.step * 3 + Math.floor(s.roundUp.step / 4))}، گرد می‌شود
                و {rial(s.roundUp.step - Math.floor(s.roundUp.step / 4))} پس‌انداز می‌شود.
              </p>
            </div>
          )}
        </Sheet>
      </Section>

      <Section>
        <Sheet>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-extrabold">تقسیم پول ورودی</h2>
              <p className="text-sm text-muted">هر شارژ خودکار بین جیب‌ها تقسیم می‌شود.</p>
            </div>
            <Toggle
              label="تقسیم پول ورودی"
              on={s.split.on}
              set={(on) => w.setSplit({ ...s.split, on })}
            />
          </div>
          <div className="mt-4 space-y-3">
            {targets.map((p) => {
              const pct = s.split.parts.find((x) => x.pocketId === p.id)?.pct ?? 0;
              return (
                <label key={p.id} className="block">
                  <span className="flex justify-between text-sm">
                    <b>{p.name}</b>
                    <span>{fa(pct)}٪</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={pct}
                    onChange={(e) => setPct(p.id, Number(e.target.value))}
                    className="w-full accent-[var(--color-lapis)]"
                  />
                </label>
              );
            })}
            <p className="text-sm text-muted">{fa(100 - totalPct)}٪ در کیف اصلی می‌ماند.</p>
          </div>
          {claim && (
            <Button
              variant="ghost"
              className="mt-3 w-full"
              onClick={() => {
                w.splitNow(key, claim.id);
                setMsg(`${rial(claim.amount)} سود بین جیب‌ها تقسیم شد.`);
              }}
            >
              تقسیم {rial(claim.amount)} سود آماده
            </Button>
          )}
        </Sheet>
      </Section>

      <Section title="واریز و پرداخت دوره‌ای">
        <ul className="stagger">
          {list.map((x) => (
            <li key={x.id} className="border-b border-line py-3 last:border-b-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <b className="block">{x.title}</b>
                  <p className="text-sm text-muted">
                    {rial(x.amount)}، {x.every === "week" ? "هر هفته" : "هر ماه"}
                  </p>
                  <p className="text-[13px] text-muted">
                    {x.paused ? "متوقف شده" : `پرداخت بعدی: ${date(x.next)}؛ ۳ روز قبل خبر می‌دهیم`}
                  </p>
                </div>
                <Pill tone={x.paused ? "warn" : "good"}>{x.paused ? "متوقف" : "فعال"}</Pill>
              </div>
              <div className="mt-2 flex flex-wrap gap-2 text-sm">
                <button
                  className="press rounded-full bg-lapis-soft px-4 py-1.5 font-semibold text-lapis-deep"
                  onClick={() => w.toggleSchedule(x.id)}
                >
                  {x.paused ? "ادامه" : "توقف"}
                </button>
                <button
                  className="press rounded-full bg-sheet px-4 py-1.5 font-semibold"
                  onClick={() => w.removeSchedule(x.id)}
                >
                  حذف
                </button>
                {!x.paused && (
                  <button
                    className="press rounded-full bg-sheet px-4 py-1.5 font-semibold text-muted"
                    onClick={() => {
                      const r = w.runSchedule(x.id);
                      setMsg(
                        r.ok ? `«${x.title}» انجام شد.` : "موجودی کافی نبود؛ اعلان فرستاده شد.",
                      );
                    }}
                  >
                    اجرای نمونه
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
        {!adding ? (
          <div className="mt-3 flex gap-2">
            <Button className="flex-1" onClick={() => setAdding("pocket")}>
              واریز به جیب
            </Button>
            <Button variant="ghost" className="flex-1" onClick={() => setAdding("payment")}>
              پرداخت خودکار
            </Button>
          </div>
        ) : (
          <Sheet className="sheet-in mt-3">
            <AmountInput value={amount} onChange={setAmount} />
            {adding === "pocket" ? (
              <Field label="به جیب">
                <select className={inputCls} value={dest} onChange={(e) => setDest(e.target.value)}>
                  {targets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field label="برای طرح">
                <select className={inputCls} value={plan} onChange={(e) => setPlan(e.target.value)}>
                  {PLANS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="تکرار">
              <select
                className={inputCls}
                value={every}
                onChange={(e) => setEvery(e.target.value as "week" | "month")}
              >
                <option value="month">هر ماه</option>
                <option value="week">هر هفته</option>
              </select>
            </Field>
            <div className="flex gap-2">
              <Button
                className="flex-1"
                disabled={parseAmount(amount) <= 0}
                onClick={() => {
                  w.addSchedule({
                    kind: adding,
                    title:
                      adding === "pocket"
                        ? `واریز به ${pName(dest)}`
                        : `پرداخت به ${PLANS.find((p) => p.id === plan)?.name}`,
                    amount: parseAmount(amount),
                    every,
                    pocketId: adding === "pocket" ? dest : undefined,
                    planId: adding === "payment" ? plan : undefined,
                    next: new Date(Date.now() + (every === "week" ? 7 : 30) * 864e5).toISOString(),
                  });
                  setAdding(null);
                  setAmount("");
                }}
              >
                ذخیره
              </Button>
              <Button variant="ghost" onClick={() => setAdding(null)}>
                انصراف
              </Button>
            </div>
          </Sheet>
        )}
      </Section>
    </div>
  );
}
