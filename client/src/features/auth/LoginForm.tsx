"use client";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Banner, Button, Field, TextButton, TextInput } from "@/components/ui";
import { isApiError } from "@/lib/api/problem";
import { fa, toLatinDigits } from "@/lib/format";
import { useIntentKey } from "@/lib/use-intent-key";
import { requestOtp } from "./api";
import { authProblemText } from "./auth-problems";
import { usePasskeySignIn, useVerifyOtp } from "./hooks";
import { passkeysSupported } from "./passkey";

const Problem = ({ error }: { error: unknown }) => (
  <div role="alert">
    <Banner tone="bad">{authProblemText(error)}</Banner>
  </div>
);

/** Seconds left of the server's resend cooldown, counted down for display; the server enforces it. */
function useCountdown(seconds: number, round: number) {
  const [left, setLeft] = useState({ round, value: seconds });
  const value = left.round === round ? left.value : seconds;
  useEffect(() => {
    if (value <= 0) return;
    const timer = setTimeout(() => setLeft({ round, value: value - 1 }), 1000);
    return () => clearTimeout(timer);
  }, [value, round]);
  return value;
}

function CodeStep({
  phone,
  resendAfter,
  round,
  resending,
  resendError,
  onResend,
  onChangePhone,
}: {
  phone: string;
  resendAfter: number;
  round: number;
  resending: boolean;
  resendError: unknown;
  onResend: () => void;
  onChangePhone: () => void;
}) {
  const router = useRouter();
  const verify = useVerifyOtp();
  const [code, setCode] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const wait = useCountdown(resendAfter, round);
  const complete = toLatinDigits(code).replace(/\D/g, "").length === 6;
  const error = verify.error ?? resendError;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!complete || verify.isPending) return;
        verify.mutate({ phone, code: code.trim() }, { onSuccess: () => router.replace("/home") });
      }}
    >
      <h2 className="mb-5 text-2xl font-extrabold">کد را وارد کن</h2>
      {!!error && <Problem error={error} />}
      <Field label={`کد ارسال‌شده به ${phone}`}>
        <TextInput
          ref={ref}
          className="text-center tracking-[.5em]"
          inputMode="numeric"
          autoComplete="one-time-code"
          dir="ltr"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </Field>
      <Button type="submit" className="w-full" disabled={!complete || verify.isPending}>
        ورود
      </Button>
      <TextButton className="mt-4 w-full" disabled={wait > 0 || resending} onClick={onResend}>
        {wait > 0 ? `ارسال دوباره تا ${fa(wait)} ثانیه‌ی دیگر` : "ارسال دوباره‌ی کد"}
      </TextButton>
      <TextButton className="mt-3 w-full" onClick={onChangePhone}>
        تغییر شماره
      </TextButton>
    </form>
  );
}

export function LoginForm() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [sent, setSent] = useState<{ phone: string; resendAfter: number; round: number } | null>(
    null,
  );
  const intent = useIntentKey();
  const send = useMutation({
    mutationFn: (number: string) => requestOtp(number, intent.keyFor({ phone: number })),
    onSuccess: (res, number) => {
      // This request is done; asking again is a new one.
      intent.done();
      setSent((s) => ({
        phone: number,
        resendAfter: res.resendAfterSeconds,
        round: (s?.round ?? 0) + 1,
      }));
    },
  });
  const passkey = usePasskeySignIn();

  return (
    <div key={sent ? "code" : "phone"} className="sheet-in w-full max-w-sm">
      {!sent ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (phone.trim() && !send.isPending) send.mutate(phone.trim());
          }}
        >
          <h2 className="mb-5 text-2xl font-extrabold">شماره‌ی موبایلت را بزن</h2>
          {send.isError &&
            (isApiError(send.error) && send.error.code === "VALIDATION" ? (
              <div role="alert">
                <Banner tone="bad">شماره‌ی موبایل درست نیست؛ مثل ۰۹۱۲۱۲۳۴۵۶۷.</Banner>
              </div>
            ) : (
              <Problem error={send.error} />
            ))}
          {passkey.isError && <Problem error={passkey.error} />}
          <Field label="شماره‌ی موبایل">
            <TextInput
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              placeholder="۰۹۱۲۱۲۳۴۵۶۷"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </Field>
          <Button type="submit" className="w-full" disabled={!phone.trim() || send.isPending}>
            ادامه
          </Button>
          {passkeysSupported() && (
            <Button
              variant="ghost"
              className="mt-3 w-full"
              disabled={passkey.isPending}
              onClick={() =>
                passkey.mutate(undefined, { onSuccess: () => router.replace("/home") })
              }
            >
              ورود با اثرانگشت یا چهره
            </Button>
          )}
        </form>
      ) : (
        <CodeStep
          phone={sent.phone}
          resendAfter={sent.resendAfter}
          round={sent.round}
          resending={send.isPending}
          resendError={send.error}
          onResend={() => send.mutate(sent.phone)}
          onChangePhone={() => {
            send.reset();
            setSent(null);
          }}
        />
      )}
    </div>
  );
}
