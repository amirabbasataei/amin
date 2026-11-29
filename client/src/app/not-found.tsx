import Link from "next/link";
import AppShell from "@/features/shell/AppShell";

export default function NotFound() {
  // Wrapped in the app shell so a signed-in user keeps the navigation (a signed-out visitor is
  // sent to the landing page, as before).
  return (
    <AppShell>
      <main className="p-10 text-center">
        <p className="mb-3">این صفحه پیدا نشد.</p>
        <Link className="text-lapis underline" href="/home">
          بازگشت به امین
        </Link>
      </main>
    </AppShell>
  );
}
