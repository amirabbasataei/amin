"use client";
import { ErrorState } from "@/components/ui";
import { t } from "@/copy/fa";
import { problemMessage } from "@/copy/problem-messages";
import { isApiError } from "@/lib/api/problem";

/** `ErrorState` for any thrown value: Persian message from the code, request id when the API sent one. */
export function QueryErrorState({
  error,
  onRetry,
  title = t.errors.loadFailed,
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <ErrorState
      title={title}
      message={problemMessage(error)}
      requestId={isApiError(error) ? error.requestId : undefined}
      onRetry={onRetry}
    />
  );
}
