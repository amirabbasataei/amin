import Link from "next/link";
import { RotatingWord, Tiles } from "@/components/Brand";
import { Mark } from "@/components/Logo";
import { LoginForm } from "@/features/auth/LoginForm";

export default function Login() {
  return (
    <div className="grid min-h-dvh md:grid-cols-[1.25fr_1fr]">
      <section className="relative flex min-h-[46dvh] flex-col justify-center overflow-hidden bg-lapis px-8 text-white md:min-h-dvh md:px-16">
        <Tiles />
        <div className="relative">
          <Link href="/" aria-label="صفحه‌ی اصلی امین" className="mark-in block w-fit">
            <Mark size={84} light spin />
          </Link>
          <h1 className="mt-8 text-[clamp(40px,6.5vw,76px)] font-black leading-[1.2]">
            <RotatingWord />
            <br />
            همه نزد امین
          </h1>
        </div>
      </section>
      <main className="flex items-center justify-center px-6 py-10">
        <LoginForm />
      </main>
    </div>
  );
}
