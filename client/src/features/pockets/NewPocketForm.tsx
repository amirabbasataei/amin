"use client";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import * as Ic from "@/components/Icons";
import {
  AmountInput,
  Banner,
  Button,
  ChipGroup,
  Field,
  SwatchPicker,
  TextInput,
} from "@/components/ui";
import { problemText } from "@/features/errors/problem-text";
import { formatAmount } from "@/lib/format";
import { isPositive } from "@/lib/money";
import { POCKET_COLORS } from "@/lib/pocket-colors";
import { useIntentKey } from "@/lib/use-intent-key";
import { createPocket, useRefreshPockets, type NewPocket } from "./api";
import { CardFace, POCKET_ICONS } from "./PocketCard";

const ICON_OPTIONS = ["house", "plane", "car", "gift", "heart", "cash"].map((k) => {
  const I = POCKET_ICONS[k] ?? Ic.Gift;
  return { value: k, ariaLabel: k, label: <I /> };
});

/** A new goal pocket. Locking is a separate, irreversible step on the pocket's own page. */
export function NewPocketForm({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [color, setColor] = useState("firoozeh");
  const [icon, setIcon] = useState("plane");
  const intent = useIntentKey();
  const refresh = useRefreshPockets();
  const create = useMutation({
    mutationFn: (body: NewPocket) => createPocket(body, intent.keyFor(body)),
    onSuccess: async () => {
      intent.done();
      await refresh();
      onClose();
    },
  });

  return (
    <div className="sheet-in mb-8 grid gap-6 rounded-[28px] bg-sheet p-5 md:grid-cols-2">
      <div className="self-start">
        <CardFace
          big
          name={name || "جیب جدید"}
          value={formatAmount(goal || "0")}
          note="پیش‌نمایش"
          color={color}
          icon={icon}
        />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || create.isPending) return;
          create.mutate({
            name: name.trim(),
            color,
            icon,
            ...(goal && isPositive(goal) ? { goalMinor: goal } : {}),
          });
        }}
      >
        {create.isError && (
          <div role="alert">
            <Banner tone="bad">{problemText(create.error)}</Banner>
          </div>
        )}
        <Field label="نام جیب">
          <TextInput
            maxLength={40}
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
        <div className="flex gap-2">
          <Button type="submit" className="flex-1" disabled={!name.trim() || create.isPending}>
            ساختن جیب
          </Button>
          <Button variant="ghost" onClick={onClose}>
            انصراف
          </Button>
        </div>
      </form>
    </div>
  );
}
