"use client";
import { Button } from "@/components/ui";
import { t } from "@/copy/fa";

/** Last-resort boundary for a failed page. Never shows the error text: it may hold personal data. */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-5 text-center">
      <div className="flex flex-col items-center gap-3">
        <h1 className="text-xl font-extrabold">{t.errors.title}</h1>
        <p className="text-muted">{t.errors.pageBody}</p>
        {error.digest ? (
          <p className="text-xs text-muted">
            {t.requestId}: <bdi dir="ltr">{error.digest}</bdi>
          </p>
        ) : null}
        <Button onClick={reset}>{t.retry}</Button>
      </div>
    </main>
  );
}
