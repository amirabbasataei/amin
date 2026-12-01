"use client";
import { useState, type ReactNode } from "react";
import { t } from "@/copy/fa";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { Ltr } from "./Display";
import { TextAreaField } from "./Field";

const MIN_REASON = 5;

/**
 * Personal data shown masked by default (see `maskPhone`, `maskIban`, ... in `@amin/fa-kit`). When
 * `onReveal` is given there is a reveal button: it asks for a reason, calls `onReveal(reason)` (which must
 * fetch the real value through an audited, permissioned endpoint) and shows the result in place. Without
 * `onReveal` the value can never be revealed from this component. The revealed value is dropped again when
 * the staff member hides it.
 */
export function MaskedValue({
  masked,
  label,
  ltr = true,
  onReveal,
  errorMessage,
}: {
  masked: string;
  /** What the value is ("شماره‌ی موبایل"), for the button's accessible name and the dialog title. */
  label: string;
  ltr?: boolean;
  onReveal?: (reason: string) => Promise<string>;
  errorMessage?: (error: unknown) => string;
}) {
  const [revealed, setRevealed] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shown: ReactNode = revealed ?? masked;

  const submit = async () => {
    if (!onReveal) return;
    setBusy(true);
    setError(null);
    try {
      setRevealed(await onReveal(reason.trim()));
      setAsking(false);
      setReason("");
    } catch (e) {
      setError(errorMessage ? errorMessage(e) : t.errors.loadFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex items-center gap-2">
      {ltr ? <Ltr className="font-mono">{shown}</Ltr> : <span>{shown}</span>}
      {onReveal ? (
        revealed === null ? (
          <Button
            variant="ghost"
            className="min-h-7 px-2 text-xs"
            aria-label={`${t.reveal} ${label}`}
            onClick={() => setAsking(true)}
          >
            {t.reveal}
          </Button>
        ) : (
          <Button
            variant="ghost"
            className="min-h-7 px-2 text-xs"
            aria-label={`${t.hide} ${label}`}
            onClick={() => setRevealed(null)}
          >
            {t.hide}
          </Button>
        )
      ) : null}
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        title={`${t.reveal} ${label}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAsking(false)}>
              {t.cancel}
            </Button>
            <Button loading={busy} disabled={reason.trim().length < MIN_REASON} onClick={submit}>
              {t.reveal}
            </Button>
          </>
        }
      >
        <TextAreaField
          label="دلیل نمایش"
          hint="این اقدام همراه با دلیل در سابقه‌ی حسابرسی ثبت می‌شود."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          error={error}
        />
      </Dialog>
    </span>
  );
}
