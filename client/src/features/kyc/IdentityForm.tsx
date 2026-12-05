"use client";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Banner, Button, Field, Select, TextInput } from "@/components/ui";
import { problemText } from "@/features/errors/problem-text";
import { faDigits, toLatinDigits } from "@/lib/format";
import { useIntentKey } from "@/lib/use-intent-key";
import { useRefreshIdentity, verifyIdentity, type IdentityInput } from "./api";

const MONTHS = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
];

const digits = (s: string) => toLatinDigits(s).replace(/\D/g, "");

/** Level 1: national ID and Jalali birth date. The server checks both; nothing is judged here. */
export function IdentityForm() {
  const [nationalId, setNationalId] = useState("");
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("1");
  const [year, setYear] = useState("");
  const intent = useIntentKey();
  const refresh = useRefreshIdentity();
  const verify = useMutation({
    mutationFn: (body: IdentityInput) => verifyIdentity(body, intent.keyFor(body)),
    onSuccess: async () => {
      intent.done();
      await refresh();
    },
  });
  const ready = digits(nationalId).length === 10 && !!digits(day) && digits(year).length === 4;

  return (
    <form
      className="mt-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready || verify.isPending) return;
        verify.mutate({
          nationalId: digits(nationalId),
          birthDate: {
            year: Number(digits(year)),
            month: Number(month),
            day: Number(digits(day)),
          },
        });
      }}
    >
      {verify.isError && (
        <div role="alert">
          <Banner tone="bad">{problemText(verify.error)}</Banner>
        </div>
      )}
      <Field label="کد ملی">
        <TextInput
          dir="ltr"
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          value={nationalId}
          onChange={(e) => setNationalId(e.target.value)}
        />
      </Field>
      <div className="grid grid-cols-3 gap-2">
        <Field label="روز تولد">
          <TextInput inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
        <Field label="ماه تولد">
          <Select value={month} onChange={(e) => setMonth(e.target.value)}>
            {MONTHS.map((name, i) => (
              <option key={name} value={String(i + 1)}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="سال تولد">
          <TextInput
            inputMode="numeric"
            maxLength={4}
            placeholder={faDigits(1370)}
            value={year}
            onChange={(e) => setYear(e.target.value)}
          />
        </Field>
      </div>
      <Button type="submit" className="w-full" disabled={!ready || verify.isPending}>
        تأیید هویت
      </Button>
    </form>
  );
}
