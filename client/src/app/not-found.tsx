import Link from "next/link";
export default function NotFound() {
  return (
    <main className="p-10 text-center">
      <p className="mb-3">این صفحه پیدا نشد.</p>
      <Link className="text-lapis underline" href="/home">
        بازگشت به امین
      </Link>
    </main>
  );
}
