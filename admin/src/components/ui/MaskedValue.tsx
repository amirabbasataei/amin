"use client";
import { useState, type ReactNode } from "react";
import { t } from "@/copy/fa";
import { Button } from "./Button";
import { Ltr } from "./Display";
import { ReasonDialog } from "./ReasonDialog";

/**
 * Personal data shown masked by default. When `onReveal` is given there is a reveal button: it asks for a
 * reason, calls `onReveal(reason)` (which must fetch the real value through an audited, permissioned
 * endpoint) and shows the result in place. Without `onReveal` the value can never be revealed from this
 * component. The revealed value lives only in this component's state: hiding it or leaving the screen drops
 * it.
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shown: ReactNode = revealed ?? masked;

  const close = () => {
    setAsking(false);
    setError(null);
  };

  const submit = async (reason: string) => {
    if (!onReveal) return;
    setBusy(true);
    setError(null);
    try {
      setRevealed(await onReveal(reason));
      close();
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
      {onReveal ? (
        <ReasonDialog
          open={asking}
          onClose={close}
          title={`${t.reveal} ${label}`}
          fieldLabel={t.reasonDialog.revealLabel}
          confirmLabel={t.reveal}
          pending={busy}
          error={error}
          onConfirm={submit}
        />
      ) : null}
    </span>
  );
}
