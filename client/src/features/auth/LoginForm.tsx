"use client";
import { useEffect, useRef, useState } from "react";
import * as Ic from "@/components/Icons";
import { Button, Field, TextButton, TextInput } from "@/components/ui";
import { useWallet } from "@/lib/store";
import { passkeyError, signInPasskey } from "./passkey";

function CodeStep({
  phone,
  onSubmit,
  onChangePhone,
}: {
  phone: string;
  onSubmit: () => void;
  onChangePhone: () => void;
}) {
  const [code, setCode] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <h2 className="mb-5 text-2xl font-extrabold">کد را وارد کن</h2>
      <Field label={`کد ارسال‌شده به ${phone}`}>
        <TextInput
          ref={ref}
          className="text-center tracking-[.5em]"
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </Field>
      <Button type="submit" className="w-full">
        ورود
      </Button>
      <TextButton className="mt-4 w-full" onClick={onChangePhone}>
        تغییر شماره
      </TextButton>
    </form>
  );
}

export function LoginForm() {
  const { signIn, state } = useWallet();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [linked, setLinked] = useState(false);
  const [err, setErr] = useState("");
  const digits = phone.replace(/[^0-9۰-۹]/g, "").length;

  return (
    <div key={step} className="sheet-in w-full max-w-sm">
      {step === "phone" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (digits < 11) {
              setErr("شماره‌ی موبایل را کامل وارد کنید؛ ۱۱ رقم.");
              return;
            }
            setErr("");
            setStep("code");
          }}
        >
          <h2 className="mb-5 text-2xl font-extrabold">شماره‌ی موبایلت را بزن</h2>
          <Field
            label="شماره‌ی موبایل"
            hint={err ? <span className="text-bad">{err}</span> : undefined}
          >
            <TextInput
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              placeholder="۰۹۱۲۱۲۳۴۵۶۷"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </Field>
          <Button type="submit" className="w-full">
            ادامه
          </Button>
          {state.passkeyId && (
            <Button
              variant="ghost"
              className="mt-3 w-full"
              onClick={async () => {
                setErr("");
                try {
                  await signInPasskey(state.passkeyId!);
                  signIn(false);
                } catch (e) {
                  setErr(passkeyError(e));
                }
              }}
            >
              <Ic.Finger />
              ورود با اثرانگشت
            </Button>
          )}
          <TextButton
            className="mt-4 w-full hover:text-lapis"
            onClick={() => {
              setLinked(true);
              setPhone("۰۹۱۲۱۲۳۴۵۶۷");
              setStep("code");
            }}
          >
            حساب قبلی دارم
          </TextButton>
        </form>
      ) : (
        <CodeStep
          phone={phone}
          onSubmit={() => signIn(linked)}
          onChangePhone={() => {
            setStep("phone");
            setLinked(false);
          }}
        />
      )}
    </div>
  );
}
