"use client";
import { useEffect, useState } from "react";
import AutoSettings from "@/components/AutoSettings";
import PocketCard, { CardFace, POCKET_ICONS } from "@/components/PocketCard";
import {
  AmountInput,
  Button,
  Field,
  Page,
  PageHead,
  inputCls,
  useQueryParam,
} from "@/components/ui";
import { useWallet } from "@/lib/store";
import * as Ic from "@/components/Icons";
import { POCKET_COLORS, parseAmount } from "@/lib/format";

const choices = ["house", "plane", "car", "gift", "heart", "cash"];

export default function Pockets() {
  const { state, createPocket } = useWallet();
  const q = useQueryParam("new");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [color, setColor] = useState("firoozeh");
  const [icon, setIcon] = useState("plane");
  const [lock, setLock] = useState(0);
  useEffect(() => {
    if (q) setOpen(true);
  }, [q]);

  return (
    <Page wide>
      <PageHead
        back="/home"
        title="جیب‌ها"
        sub="برای هر هدف یک جیب با رنگ خودش بسازید."
        action={!open && <Button onClick={() => setOpen(true)}>جیب جدید</Button>}
      />
      {open && (
        <div className="sheet-in mb-8 grid gap-6 rounded-[28px] bg-sheet p-5 md:grid-cols-2">
          <div className="self-start">
            <CardFace
              big
              name={name || "جیب جدید"}
              value={goal ? goal : "۰"}
              note={lock ? "قفل‌شده" : "پیش‌نمایش"}
              locked={lock > 0}
              color={color}
              icon={icon}
            />
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              createPocket(
                name.trim(),
                parseAmount(goal) || undefined,
                color,
                icon,
                lock ? new Date(Date.now() + lock * 30 * 864e5).toISOString() : undefined,
              );
              setName("");
              setGoal("");
              setLock(0);
              setOpen(false);
            }}
          >
            <Field label="نام جیب">
              <input
                className={inputCls}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثلاً سفر شمال"
              />
            </Field>
            <div className="mb-4">
              <span className="mb-1.5 block text-sm font-semibold">مبلغ هدف (اختیاری)</span>
              <AmountInput value={goal} onChange={setGoal} />
            </div>
            <fieldset className="mb-4">
              <legend className="mb-2 text-sm font-semibold">رنگ</legend>
              <div className="flex flex-wrap gap-3">
                {Object.entries(POCKET_COLORS).map(([k, c]) => (
                  <button
                    key={k}
                    type="button"
                    aria-label={c.name}
                    aria-pressed={color === k}
                    onClick={() => setColor(k)}
                    className={`press size-10 rounded-full ${color === k ? "pop ring-2 ring-ink ring-offset-2" : ""}`}
                    style={{ background: `linear-gradient(135deg, ${c.from}, ${c.to})` }}
                  />
                ))}
              </div>
            </fieldset>
            <fieldset className="mb-5">
              <legend className="mb-2 text-sm font-semibold">آیکون</legend>
              <div className="flex flex-wrap gap-2">
                {choices.map((k) => {
                  const I = POCKET_ICONS[k];
                  return (
                    <button
                      key={k}
                      type="button"
                      aria-label={k}
                      aria-pressed={icon === k}
                      onClick={() => setIcon(k)}
                      className={`press grid size-11 place-items-center rounded-full ${icon === k ? "pop bg-lapis text-white" : "bg-white text-ink"}`}
                    >
                      <I />
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <fieldset className="mb-5">
              <legend className="mb-2 text-sm font-semibold">قفل کردن جیب</legend>
              <div className="flex flex-wrap gap-2">
                {[
                  [0, "بدون قفل"],
                  [3, "۳ ماه"],
                  [6, "۶ ماه"],
                  [12, "۱ سال"],
                ].map(([m, l]) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={lock === m}
                    onClick={() => setLock(m as number)}
                    className={`press rounded-full px-4 py-1.5 text-sm font-semibold ${lock === m ? "pop bg-lapis text-white" : "bg-white text-ink"}`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="flex gap-2">
              <Button type="submit" className="flex-1" disabled={!name.trim()}>
                ساختن جیب
              </Button>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                انصراف
              </Button>
            </div>
          </form>
        </div>
      )}
      <ul className="stagger mb-10 grid gap-x-4 gap-y-6 pt-2 sm:grid-cols-2 lg:grid-cols-3">
        {state.pockets
          .filter((p) => p.id !== "main")
          .map((p) => (
            <li key={p.id}>
              <PocketCard p={p} />
            </li>
          ))}
      </ul>
      <section id="settings" className="scroll-mt-20 rounded-[28px] border border-line p-5">
        <h2 className="flex items-center gap-2 text-xl font-extrabold">
          <Ic.Gear />
          تنظیمات و قواعد جیب‌ها
        </h2>
        <p className="mb-4 text-sm text-muted">
          گرد کردن پرداخت‌ها، تقسیم پول ورودی و واریز یا پرداخت دوره‌ای را اینجا تنظیم کنید. برای
          قفل کردن، وارد جیب هدف شوید.
        </p>
        <AutoSettings />
      </section>
    </Page>
  );
}
