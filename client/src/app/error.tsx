"use client";
import { Button, LinkButton } from "@/components/ui";

/** Last-resort boundary for a failed page. Never shows the error text: it may hold user data. */
export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm place-items-center px-5 text-center">
      <div>
        <h1 className="mb-2 text-2xl font-extrabold">مشکلی پیش آمد</h1>
        <p className="mb-6 text-muted">
          صفحه باز نشد. پولی از حساب شما کم یا به آن اضافه نشده. دوباره امتحان کنید.
        </p>
        <div className="flex flex-col gap-2">
          <Button onClick={reset}>امتحان دوباره</Button>
          <LinkButton variant="ghost" href="/home">
            بازگشت به خانه
          </LinkButton>
        </div>
      </div>
    </main>
  );
}
