"use client";
import { useState } from "react";
import {
  AmountInput,
  Banner,
  Button,
  Card,
  ChipGroup,
  Field,
  Pill,
  Section,
  Select,
  Switch,
} from "@/components/ui";
import { date, fa, parseAmount, rial } from "@/lib/format";
import { PLANS } from "@/lib/seed";
import { newIdempotencyKey } from "@/lib/idempotency";
import { useWallet } from "@/lib/store";
import { usePocketName } from "@/features/wallet/selectors";

const steps = [
  { value: 10_000, label: "۱۰ هزار ریال" },
  { value: 100_000, label: "۱۰۰ هزار ریال" },
  { value: 1_000_000, label: "۱ میلیون ریال" },
];

const pillAction = "press rounded-full px-4 py-1.5 font-semibold";

export default function AutomationSettings() {
  const w = useWallet();
  const s = w.state;
  const pName = usePocketName();
  const targets = s.pockets.filter((p) => p.type === "goal");
  const [adding, setAdding] = useState<null | "pocket" | "payment">(null);
  const [amount, setAmount] = useState("");
  const [every, setEvery] = useState<"week" | "month">("month");
  const [dest, setDest] = useState("emergency");
  const [plan, setPlan] = useState(PLANS[0].id);
  const [msg, setMsg] = useState("");
  const claim = s.holdings.find((h) => h.state === "claimable" && h.assetId === "rial");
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
        <Card>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-extrabold">گرد کردن پرداخت‌ها</h2>
              <p className="text-sm text-muted">باقی‌مانده‌ی هر پرداخت به پس‌انداز می‌رود.</p>
            </div>
            <Switch label="گرد کردن" on={s.roundUp.on} onChange={(on) => w.setRoundUp({ on })} />
          </div>
          {s.roundUp.on && (
            <div className="sheet-in mt-4">
              <p className="mb-2 text-sm font-semibold">گرد کردن تا ضریب</p>
              <ChipGroup
                label="ضریب گرد کردن"
                className="mb-4 flex-wrap"
                options={steps}
                selected={[s.roundUp.step]}
                onToggle={(step) => w.setRoundUp({ step })}
              />
              <Field label="ریخته شود در">
                <Select
                  value={s.roundUp.pocketId}
                  onChange={(e) => w.setRoundUp({ pocketId: e.target.value })}
                >
                  {targets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <p className="text-[13px] text-muted">
                مثال: پرداخت {rial(s.roundUp.step * 3 + Math.floor(s.roundUp.step / 4))}، گرد می‌شود
                و {rial(s.roundUp.step - Math.floor(s.roundUp.step / 4))} پس‌انداز می‌شود.
              </p>
            </div>
          )}
        </Card>
      </Section>

      <Section>
        <Card>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-extrabold">تقسیم پول ورودی</h2>
              <p className="text-sm text-muted">هر شارژ خودکار بین جیب‌ها تقسیم می‌شود.</p>
            </div>
            <Switch
              label="تقسیم پول ورودی"
              on={s.split.on}
              onChange={(on) => w.setSplit({ ...s.split, on })}
            />
          </div>
          <div className="mt-4 space-y-3">
            {targets.map((p) => {
              const pct = s.split.parts.find((x) => x.pocketId === p.id)?.pct ?? 0;
              return (
                <div key={p.id}>
                  <label htmlFor={`split-${p.id}`} className="flex justify-between text-sm">
                    <b>{p.name}</b>
                    <span>{fa(pct)}٪</span>
                  </label>
                  <input
                    id={`split-${p.id}`}
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={pct}
                    onChange={(e) => setPct(p.id, Number(e.target.value))}
                    className="w-full accent-[var(--color-lapis)]"
                  />
                </div>
              );
            })}
            <p className="text-sm text-muted">{fa(100 - totalPct)}٪ در کیف اصلی می‌ماند.</p>
          </div>
          {claim && (
            <Button
              variant="ghost"
              className="mt-3 w-full"
              onClick={() => {
                // One key per click: a key shared by the component would turn every split after
                // the first into a replay of the first one.
                w.splitNow(newIdempotencyKey(), claim.id);
                setMsg(`${rial(claim.amount)} سود بین جیب‌ها تقسیم شد.`);
              }}
            >
              تقسیم {rial(claim.amount)} سود آماده
            </Button>
          )}
        </Card>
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
                  type="button"
                  className={`${pillAction} bg-lapis-soft text-lapis-deep`}
                  onClick={() => w.toggleSchedule(x.id)}
                >
                  {x.paused ? "ادامه" : "توقف"}
                </button>
                <button
                  type="button"
                  className={`${pillAction} bg-sheet`}
                  onClick={() => w.removeSchedule(x.id)}
                >
                  حذف
                </button>
                {!x.paused && (
                  <button
                    type="button"
                    className={`${pillAction} bg-sheet text-muted`}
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
          <Card className="sheet-in mt-3">
            <AmountInput value={amount} onChange={setAmount} />
            {adding === "pocket" ? (
              <Field label="به جیب">
                <Select value={dest} onChange={(e) => setDest(e.target.value)}>
                  {targets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <Field label="برای طرح">
                <Select value={plan} onChange={(e) => setPlan(e.target.value)}>
                  {PLANS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="تکرار">
              <Select value={every} onChange={(e) => setEvery(e.target.value as "week" | "month")}>
                <option value="month">هر ماه</option>
                <option value="week">هر هفته</option>
              </Select>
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
          </Card>
        )}
      </Section>
    </div>
  );
}
