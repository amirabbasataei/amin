"use client";
import Link from "next/link";
import { useState } from "react";
import { RotatingWord, Tiles } from "@/components/Brand";
import { Mark } from "@/components/Logo";
import { Button, Field, inputCls } from "@/components/ui";
import { useWallet } from "@/lib/store";
import * as Ic from "@/components/Icons";
import { passkeyError, signInPasskey } from "@/lib/passkey";

export default function Login() {
  const { signIn, state } = useWallet();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [linked, setLinked] = useState(false);
  const [err, setErr] = useState("");
  const digits = phone.replace(/[^0-9۰-۹]/g, "").length;

  return (
    <div className="grid min-h-dvh md:grid-cols-[1.25fr_1fr]">
      <section className="relative flex min-h-[46dvh] flex-col justify-center overflow-hidden bg-lapis px-8 text-white md:min-h-dvh md:px-16">
        <Tiles />
        <div className="relative">
          <Link href="/" aria-label="صفحه‌ی اصلی امین" className="mark-in block w-fit">
            <Mark size={84} light spin />
          </Link>
          <h1 className="mt-8 text-[clamp(40px,6.5vw,76px)] font-black leading-[1.2]">
            <RotatingWord />
            <br />
            همه نزد امین
          </h1>
        </div>
      </section>
      <main className="flex items-center justify-center px-6 py-10">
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
                <input
                  className={inputCls}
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
              <button
                type="button"
                className="mt-4 w-full text-sm text-muted hover:text-lapis"
                onClick={() => {
                  setLinked(true);
                  setPhone("۰۹۱۲۱۲۳۴۵۶۷");
                  setStep("code");
                }}
              >
                حساب قبلی دارم
              </button>
            </form>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                signIn(linked);
              }}
            >
              <h2 className="mb-5 text-2xl font-extrabold">کد را وارد کن</h2>
              <Field label={`کد ارسال‌شده به ${phone}`} hint="نسخه‌ی نمایشی: هر کدی قبول است.">
                <input
                  className={`${inputCls} text-center tracking-[.5em]`}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </Field>
              <Button type="submit" className="w-full">
                ورود
              </Button>
              <button
                type="button"
                className="mt-4 w-full text-sm text-muted"
                onClick={() => {
                  setStep("phone");
                  setLinked(false);
                }}
              >
                تغییر شماره
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
