"use client";
import { useEffect, useRef, useState } from "react";
import { Banner, Button, Dialog, Field, TextButton, TextInput } from "@/components/ui";
import { authProblemText } from "./auth-problems";
import {
  passkeysSupported,
  stepUpWithPasskey,
  type PasskeyApi,
  type StepUpPurpose,
} from "./passkey";

/** What the dialog needs from the API client (Phase 12 implements it over `/auth/step-up/*`). */
export interface StepUpApi extends Pick<PasskeyApi, "stepUpOptions" | "stepUp"> {
  /** Texts a code to the account's own number. */
  requestOtp(purpose: StepUpPurpose): Promise<{ resendAfterSeconds: number }>;
  verifyOtp(purpose: StepUpPurpose, code: string): Promise<void>;
}

export type StepUpMethod = "otp" | "passkey";

const WHY: Record<StepUpPurpose, string> = {
  withdraw: "برای برداشت، یک بار دیگر هویتتان را تأیید کنید.",
  bank_account: "برای تغییر حساب بانکی، یک بار دیگر هویتتان را تأیید کنید.",
  passkey: "برای تغییر اثرانگشت و چهره‌ی ثبت‌شده، یک بار دیگر هویتتان را تأیید کنید.",
  gift: "برای فرستادن هدیه، یک بار دیگر هویتتان را تأیید کنید.",
  org_withdraw: "برای برداشت از حساب سازمان، یک بار دیگر هویتتان را تأیید کنید.",
  pocket_lock: "قفل جیب برگشت‌پذیر نیست؛ برای ادامه یک بار دیگر هویتتان را تأیید کنید.",
};

/**
 * Asks for a fresh proof of identity before a sensitive action. Open it when the API answers
 * `401 STEP_UP_REQUIRED`: pass the `purpose` and `methods` of that problem, and retry the action in
 * `onDone` (with the same idempotency key, since nothing happened the first time). The server decides
 * whether the proof is good; this only runs the ceremony or collects the code.
 */
export function StepUpDialog({
  open,
  purpose,
  methods,
  api,
  onDone,
  onClose,
}: {
  open: boolean;
  purpose: StepUpPurpose;
  /** `methods` of the `STEP_UP_REQUIRED` problem: what this account can use right now. */
  methods: readonly StepUpMethod[];
  api: StepUpApi;
  onDone: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} label="تأیید هویت" placement="bottom">
      <Body purpose={purpose} methods={methods} api={api} onDone={onDone} onClose={onClose} />
    </Dialog>
  );
}

function Body({
  purpose,
  methods,
  api,
  onDone,
  onClose,
}: {
  purpose: StepUpPurpose;
  methods: readonly StepUpMethod[];
  api: StepUpApi;
  onDone: () => void;
  onClose: () => void;
}) {
  const canPasskey = methods.includes("passkey") && passkeysSupported();
  const [step, setStep] = useState<"choose" | "code">("choose");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const codeRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (step === "code") codeRef.current?.focus();
  }, [step]);

  /** One attempt at a time: a second tap while the first is running is ignored. */
  const run = async (action: () => Promise<void>, then?: () => void) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
      then?.();
    } catch (e) {
      setError(authProblemText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sheet-in w-full max-w-sm rounded-t-[28px] bg-white p-5 pb-8">
      <h2 className="mb-1 text-xl font-extrabold">تأیید هویت</h2>
      <p className="mb-4 text-sm text-muted">{WHY[purpose]}</p>
      {error && (
        <div role="alert">
          <Banner tone="bad">{error}</Banner>
        </div>
      )}

      {step === "choose" ? (
        <>
          {canPasskey && (
            <Button
              className="mb-3 w-full"
              disabled={busy}
              onClick={() => run(() => stepUpWithPasskey(api, purpose), onDone)}
            >
              تأیید با اثرانگشت یا چهره
            </Button>
          )}
          <Button
            variant={canPasskey ? "ghost" : "primary"}
            className="w-full"
            disabled={busy}
            onClick={() =>
              run(
                async () => {
                  await api.requestOtp(purpose);
                },
                () => setStep("code"),
              )
            }
          >
            دریافت کد پیامکی
          </Button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => api.verifyOtp(purpose, code.trim()), onDone);
          }}
        >
          <Field label="کد ارسال‌شده به شماره‌ی شما">
            <TextInput
              ref={codeRef}
              className="text-center tracking-[.5em]"
              inputMode="numeric"
              autoComplete="one-time-code"
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </Field>
          <Button type="submit" className="w-full" disabled={busy || code.trim().length < 6}>
            تأیید
          </Button>
          <TextButton className="mt-3 w-full" onClick={() => setStep("choose")}>
            روش دیگر
          </TextButton>
        </form>
      )}
      <TextButton className="mt-4 w-full" onClick={onClose}>
        انصراف
      </TextButton>
    </div>
  );
}
