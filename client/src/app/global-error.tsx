"use client";
import "@fontsource-variable/estedad/index.css";
import "./globals.css";
import { Button } from "@/components/ui";

/** Replaces the root layout when it fails, so it brings its own <html>. */
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="fa" dir="rtl">
      <body className="min-h-dvh bg-paper font-sans text-[15.5px] leading-7 text-ink antialiased">
        <main className="mx-auto grid min-h-dvh max-w-sm place-items-center px-5 text-center">
          <div>
            <h1 className="mb-2 text-2xl font-extrabold">مشکلی پیش آمد</h1>
            <p className="mb-6 text-muted">
              امین باز نشد. پولی از حساب شما کم یا به آن اضافه نشده. دوباره امتحان کنید.
            </p>
            <Button onClick={reset}>امتحان دوباره</Button>
          </div>
        </main>
      </body>
    </html>
  );
}
