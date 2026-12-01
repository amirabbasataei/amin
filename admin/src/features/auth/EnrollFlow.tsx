"use client";
import { toLatinDigits } from "@amin/fa-kit";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Banner, Button, Checkbox, Ltr, QrCode, TextField } from "@/components/ui";
import { t } from "@/copy/fa";
import { problemMessage } from "@/copy/problem-messages";
import { isApiError } from "@/lib/api/problem";
import { RecoveryCodes } from "./RecoveryCodes";
import { useEnrollConfirm, useEnrollStart } from "./hooks";

/**
 * First sign-in: set up the authenticator (QR drawn locally, secret shown once), confirm with a code, then
 * show the recovery codes once. Nothing here is stored in the browser; leaving the page loses the codes,
 * which is why continuing needs an explicit "I saved them".
 */
export function EnrollFlow() {
  const router = useRouter();
  const start = useEnrollStart();
  const confirm = useEnrollConfirm();
  const [code, setCode] = useState("");
  const [saved, setSaved] = useState(false);

  const sessionGone = (error: unknown) => {
    if (isApiError(error) && error.code === "UNAUTHENTICATED") router.replace("/login?ended=1");
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    confirm.mutate(toLatinDigits(code).replace(/\s/g, ""), { onError: sessionGone });
  };

  // Step 3: recovery codes (shown once).
  if (confirm.data) {
    const { recoveryCodes, mustChangePassword } = confirm.data;
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-extrabold text-ink">{t.enroll.codesTitle}</h1>
        <Banner tone="warn">{t.enroll.codesWarning}</Banner>
        <RecoveryCodes codes={recoveryCodes} />
        <Checkbox
          label={t.enroll.codesSaved}
          checked={saved}
          onChange={(e) => setSaved(e.target.checked)}
        />
        <Button disabled={!saved} onClick={() => router.replace(mustChangePassword ? "/me" : "/")}>
          {t.enroll.continue}
        </Button>
      </div>
    );
  }

  // Step 1: ask the server for a secret (a button, not an effect: each call makes a new secret).
  if (!start.data) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-extrabold text-ink">{t.enroll.title}</h1>
        <p className="text-muted">{t.enroll.intro}</p>
        {start.isError ? <Banner tone="bad">{problemMessage(start.error)}</Banner> : null}
        <Button
          loading={start.isPending}
          onClick={() => start.mutate(undefined, { onError: sessionGone })}
        >
          {start.isPending ? t.enroll.starting : t.enroll.start}
        </Button>
      </div>
    );
  }

  // Step 2: scan, then confirm with a code.
  const { otpauthUri, secret } = start.data;
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <h1 className="text-xl font-extrabold text-ink">{t.enroll.title}</h1>
      <p className="font-semibold">{t.enroll.step1}</p>
      <div className="flex justify-center">
        <QrCode value={otpauthUri} label={t.enroll.qrLabel} />
      </div>
      <details className="rounded-md border border-line p-3">
        <summary className="cursor-pointer font-semibold">{t.enroll.manualTitle}</summary>
        <p className="mt-2 text-xs text-muted">{t.enroll.manualHint}</p>
        <p data-testid="totp-secret" className="mt-2 break-all font-mono">
          <Ltr>{secret}</Ltr>
        </p>
      </details>
      <p className="font-semibold">{t.enroll.step2}</p>
      {confirm.isError ? <Banner tone="bad">{problemMessage(confirm.error)}</Banner> : null}
      <TextField
        label={t.enroll.code}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={8}
        dir="ltr"
        required
      />
      <Button type="submit" loading={confirm.isPending} disabled={code.trim().length < 6}>
        {confirm.isPending ? t.enroll.submitting : t.enroll.submit}
      </Button>
    </form>
  );
}
