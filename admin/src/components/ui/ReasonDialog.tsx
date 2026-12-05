"use client";
import { useState, type ReactNode } from "react";
import { t } from "@/copy/fa";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { TextAreaField } from "./Field";

/** The server refuses a shorter reason. */
export const MIN_REASON = 5;
const MAX_REASON = 500;

/**
 * "Why are you doing this?": the dialog in front of an action that is written to the audit log with a
 * reason. It is only mounted while open, so the reason starts empty every time.
 */
export function ReasonDialog({
  open,
  title,
  ...rest
}: {
  open: boolean;
  title: string;
  intro?: ReactNode;
  fieldLabel?: string;
  confirmLabel: string;
  danger?: boolean;
  pending?: boolean;
  error?: string | null;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={rest.onClose} title={title}>
      <ReasonForm {...rest} />
    </Dialog>
  );
}

function ReasonForm({
  intro,
  fieldLabel = t.reasonDialog.label,
  confirmLabel,
  danger,
  pending,
  error,
  onConfirm,
  onClose,
}: Omit<Parameters<typeof ReasonDialog>[0], "open" | "title">) {
  const [reason, setReason] = useState("");
  const valid = reason.trim().length >= MIN_REASON;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onConfirm(reason.trim());
      }}
    >
      {intro ? <p className="text-muted">{intro}</p> : null}
      <TextAreaField
        label={fieldLabel}
        hint={t.reasonDialog.hint}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={3}
        maxLength={MAX_REASON}
        error={error}
      />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          {t.cancel}
        </Button>
        <Button
          type="submit"
          variant={danger ? "danger" : "primary"}
          loading={pending}
          disabled={!valid}
        >
          {confirmLabel}
        </Button>
      </div>
    </form>
  );
}
