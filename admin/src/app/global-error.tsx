"use client";
import "@fontsource-variable/estedad/index.css";
import "./globals.css";
import { Button } from "@/components/ui";
import { t } from "@/copy/fa";

/** Replaces the root layout when it fails, so it brings its own <html>. */
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="fa" dir="rtl">
      <body className="min-h-dvh bg-paper font-sans text-ink antialiased">
        <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-5 text-center">
          <div className="flex flex-col items-center gap-3">
            <h1 className="text-xl font-extrabold">{t.errors.title}</h1>
            <p className="text-muted">{t.errors.pageBody}</p>
            <Button onClick={reset}>{t.retry}</Button>
          </div>
        </main>
      </body>
    </html>
  );
}
