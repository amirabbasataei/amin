"use client";
import { useState } from "react";
import { t } from "@/copy/fa";
import { Button } from "./Button";
import { Ltr } from "./Display";

/**
 * A failed load or action: the Persian message, the request id to quote to the technical team (with a copy
 * button) and an optional retry. It takes plain strings so `components/ui` stays free of the API layer;
 * `features/errors/QueryErrorState` maps an `ApiError` onto it.
 */
export function ErrorState({
  message,
  title = t.errors.title,
  requestId,
  onRetry,
}: {
  message: string;
  title?: string;
  requestId?: string;
  onRetry?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const copyId = async () => {
    if (!requestId) return;
    try {
      await navigator.clipboard.writeText(requestId);
      setCopied(true);
    } catch {
      setCopied(false); // clipboard blocked: the id is still on screen to read out
    }
  };
  return (
    <div
      role="alert"
      className="mx-auto flex max-w-md flex-col items-center gap-3 py-8 text-center"
    >
      <h2 className="text-base font-bold text-ink">{title}</h2>
      <p className="text-muted">{message}</p>
      {requestId ? (
        <p className="flex flex-wrap items-center justify-center gap-2 text-xs text-muted">
          <span>{t.requestId}:</span>
          <Ltr className="font-mono">{requestId}</Ltr>
          <Button variant="ghost" className="min-h-7 px-2 text-xs" onClick={copyId}>
            {copied ? t.copied : t.copyRequestId}
          </Button>
        </p>
      ) : null}
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry}>
          {t.retry}
        </Button>
      ) : null}
    </div>
  );
}
