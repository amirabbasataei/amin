"use client";
import { toLatinDigits } from "@amin/fa-kit";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Banner, Button, TextField } from "@/components/ui";
import { t } from "@/copy/fa";
import { problemMessage } from "@/copy/problem-messages";
import { isApiError } from "@/lib/api/problem";
import { useTotp } from "./hooks";

/** Step 2 of sign-in: the authenticator code, or one single-use recovery code. */
export function TotpForm() {
  const router = useRouter();
  const totp = useTotp();
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState("");
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    totp.mutate(toLatinDigits(code).replace(/\s/g, ""), {
      onSuccess: (res) => router.replace(res.mustChangePassword ? "/me" : "/"),
      onError: (error) => {
        // The password step expired (5 minutes) or never happened: start again.
        if (isApiError(error) && error.code === "UNAUTHENTICATED") router.replace("/login?ended=1");
      },
    });
  };

  const switchMode = () => {
    setRecovery((r) => !r);
    setCode("");
    totp.reset();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <h1 className="text-xl font-extrabold text-ink">
        {recovery ? t.totp.recoveryTitle : t.totp.title}
      </h1>
      <p className="text-muted">{recovery ? t.totp.recoveryIntro : t.totp.intro}</p>
      {totp.isError ? <Banner tone="bad">{problemMessage(totp.error)}</Banner> : null}
      <TextField
        label={recovery ? t.totp.recoveryCode : t.totp.code}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        inputMode={recovery ? "text" : "numeric"}
        autoComplete="one-time-code"
        maxLength={recovery ? 16 : 8}
        dir="ltr"
        required
        ref={field}
      />
      <Button type="submit" loading={totp.isPending} disabled={code.trim().length < 6}>
        {totp.isPending ? t.totp.submitting : t.totp.submit}
      </Button>
      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={switchMode}>
          {recovery ? t.totp.useApp : t.totp.useRecovery}
        </Button>
        <Link href="/login" className="text-lapis underline">
          {t.totp.back}
        </Link>
      </div>
    </form>
  );
}
