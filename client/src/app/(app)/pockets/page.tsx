"use client";
import { useEffect, useState } from "react";
import * as Ic from "@/components/Icons";
import {
  AmountInput,
  Button,
  ChipGroup,
  Field,
  Page,
  PageHead,
  SwatchPicker,
  TextInput,
} from "@/components/ui";
import AutomationSettings from "@/features/pockets/AutomationSettings";
import PocketCard, { CardFace, POCKET_ICONS } from "@/features/pockets/PocketCard";
import { parseAmount } from "@/lib/format";
import { POCKET_COLORS } from "@/lib/pocket-colors";
import { useWallet } from "@/lib/store";
import { useQueryParam } from "@/lib/use-query-param";

const ICON_OPTIONS = ["house", "plane", "car", "gift", "heart", "cash"].map((k) => {
  const I = POCKET_ICONS[k];
  return { value: k, ariaLabel: k, label: <I /> };
});
const LOCK_OPTIONS = [
  { value: 0, label: "بدون قفل" },
  { value: 3, label: "۳ ماه" },
  { value: 6, label: "۶ ماه" },
  { value: 12, label: "۱ سال" },
];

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
              <TextInput
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثلاً سفر شمال"
              />
            </Field>
            <Field label="مبلغ هدف (اختیاری)">
              <AmountInput value={goal} onChange={setGoal} />
            </Field>
            <Field group label="رنگ">
              <SwatchPicker colors={POCKET_COLORS} value={color} onChange={setColor} />
            </Field>
            <Field group label="آیکون">
              <ChipGroup
                className="flex-wrap"
                variant="icon"
                options={ICON_OPTIONS}
                selected={[icon]}
                onToggle={setIcon}
              />
            </Field>
            <Field group label="قفل کردن جیب">
              <ChipGroup
                className="flex-wrap"
                options={LOCK_OPTIONS}
                selected={[lock]}
                onToggle={setLock}
              />
            </Field>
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
        <AutomationSettings />
      </section>
    </Page>
  );
}
