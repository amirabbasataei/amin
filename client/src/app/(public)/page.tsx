"use client";
import Link from "next/link";
import { useEffect, useState, type ComponentType, type CSSProperties } from "react";
import { Reveal, RotatingWord, Tiles, useInView } from "@/components/Brand";
import * as Ic from "@/components/Icons";
import Logo, { Mark } from "@/components/Logo";
import { useMe } from "@/features/auth/hooks";
import { fa } from "@/lib/format";
import { useCountUp } from "@/lib/use-count-up";

const orbit = ["پول نقد", "طلا", "سرمایه‌گذاری", "پس‌انداز", "نیکوکاری"];
const features: { icon: ComponentType<React.SVGProps<SVGSVGElement>>; t: string; d: string }[] = [
  { icon: Ic.Plus, t: "شارژ و برداشت", d: "با کارت بانکی شارژ کنید و به حساب خودتان برداشت کنید." },
  { icon: Ic.Pockets, t: "جیب هدف", d: "برای خانه، سفر یا هر هدفی یک جیب جدا بسازید." },
  { icon: Ic.Gold, t: "طلا", d: "به مبلغ دلخواه طلا بخرید و هر وقت خواستید بفروشید." },
  { icon: Ic.Trend, t: "سرمایه‌گذاری", d: "در طرح‌های تولیدی شریک شوید و سودش را همین‌جا بگیرید." },
  { icon: Ic.Heart, t: "کمک و وقف", d: "کمک کنید و ببینید پولتان کجا خرج شده است." },
  { icon: Ic.List, t: "گزارش کامل", d: "همه‌ی تراکنش‌ها در یک فهرست، آماده‌ی خروجی گرفتن." },
];
const steps = [
  { t: "حساب بسازید", d: "با شماره‌ی موبایل، در چند ثانیه." },
  { t: "حساب را شارژ کنید", d: "با درگاه بانکی، به هر مبلغی." },
  { t: "از دارایی‌تان استفاده کنید", d: "نگه دارید، جابه‌جا کنید یا رشد بدهید." },
];
const sample = [
  { n: "پول نقد", v: 42, s: "bg-lapis" },
  { n: "سرمایه‌گذاری", v: 31, s: "bg-firoozeh" },
  { n: "طلا", v: 18, s: "bg-lapis-deep" },
  { n: "پس‌انداز", v: 9, s: "bg-goal" },
];

function BalanceDemo() {
  const [ref, seen] = useInView<HTMLDivElement>();
  const v = useCountUp(seen ? 1_250_000_000 : 0, 1400);
  return (
    <div
      ref={ref}
      className="float-soft mx-auto w-full max-w-sm rounded-[32px] bg-white p-7 shadow-[0_24px_60px_-20px_rgb(28_57_187/.35)]"
    >
      <p className="text-center text-sm text-muted">موجودی نمونه</p>
      <p className="text-center text-[38px] font-black text-lapis">{fa(v)}</p>
      <p className="mb-5 text-center text-sm text-muted">ریال</p>
      <ul className="space-y-3">
        {sample.map((x, i) => (
          <li key={x.n}>
            <div className="mb-1 flex justify-between text-sm">
              <span className="font-semibold">{x.n}</span>
              <span className="text-muted">٪{fa(x.v)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-lapis-soft">
              {seen && (
                <div
                  className={`bar-anim h-full rounded-full ${x.s}`}
                  style={{ width: `${x.v}%`, animationDelay: `${i * 130}ms` }}
                />
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Before() {
  const [ref, seen] = useInView<HTMLDivElement>();
  const rows = [
    ["مبلغ", "۱۰۰٬۰۰۰٬۰۰۰ ریال"],
    ["کارمزد", "۵۰۰٬۰۰۰ ریال"],
    ["دوره‌ی قفل", "۹۰ روز"],
    ["زمان برداشت", "پس از پایان قفل"],
  ];
  return (
    <div ref={ref} className="mx-auto w-full max-w-sm rounded-[32px] bg-sheet p-7">
      {rows.map(([k, v], i) => (
        <div
          key={k}
          className={`reveal flex justify-between border-b border-line py-3 ${seen ? "in" : ""}`}
          style={{ transitionDelay: `${i * 140}ms` }}
        >
          <span className="text-muted">{k}</span>
          <b>{v}</b>
        </div>
      ))}
      <div
        className={`reveal mt-5 rounded-full bg-lapis py-3 text-center font-bold text-white ${seen ? "in" : ""}`}
        style={{ transitionDelay: "620ms" }}
      >
        تأیید
      </div>
    </div>
  );
}

export default function Landing() {
  // Only the wording of the buttons depends on it; a 401 just means "not signed in".
  const signedIn = !!useMe({ refetchOnWindowFocus: false }).data;
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const f = () => setSolid(window.scrollY > 40);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  const cta = signedIn ? "/home" : "/login";
  const ctaLabel = signedIn ? "ورود به امین" : "ساختن حساب";

  return (
    <div className="overflow-x-clip">
      <header
        className={`fixed inset-x-0 top-0 z-30 transition-colors duration-300 ${solid ? "bg-white/90 backdrop-blur" : ""}`}
      >
        <div className="mx-auto flex h-18 max-w-6xl items-center justify-between px-6">
          <Link href="/" className="press">
            <Logo light={!solid} />
          </Link>
          <Link
            href={cta}
            className={`press rounded-full px-5 py-2 text-sm font-bold ${solid ? "bg-lapis text-white" : "bg-white text-lapis-deep"}`}
          >
            {signedIn ? "ورود به امین" : "ورود"}
          </Link>
        </div>
      </header>

      <section className="on-dark relative flex min-h-dvh items-center overflow-hidden bg-lapis text-white">
        <Tiles />
        <div className="relative mx-auto grid w-full max-w-6xl items-center gap-10 px-6 pb-14 pt-28 md:grid-cols-2">
          <div>
            <h1 className="text-[clamp(44px,5.4vw,68px)] font-black leading-[1.2]">
              <RotatingWord />
              <br />
              همه نزد امین
            </h1>
            <p className="mt-5 max-w-md text-lg text-white/85">
              یک حساب ساده برای نگه‌داشتن، جابه‌جا کردن و رشد دادن دارایی‌هایتان.
            </p>
            <Link
              href={cta}
              className="press mt-8 inline-flex min-h-14 items-center rounded-full bg-white px-9 text-lg font-extrabold text-lapis-deep"
            >
              {ctaLabel}
            </Link>
          </div>
          <div className="orbit mx-auto" aria-hidden>
            <div className="orbit-line" />
            <div className="orbit-ring">
              {orbit.map((x, i) => (
                <div
                  key={x}
                  className="orbit-item"
                  style={{ "--a": `${(360 / orbit.length) * i}deg` } as CSSProperties}
                >
                  <div className="orbit-chip">
                    <span
                      className="rounded-full bg-white px-4 py-1.5 text-sm font-bold text-lapis-deep"
                      style={{ animationDelay: `${200 + i * 130}ms` }}
                    >
                      {x}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <div className="orbit-core">
              <div className="mark-in">
                <Mark size={150} light spin />
              </div>
            </div>
          </div>
        </div>
        <span
          aria-hidden
          className="hint-bob absolute bottom-6 left-1/2 -translate-x-1/2 text-white"
        >
          <Ic.Down />
        </span>
      </section>

      <section className="bg-sheet py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 md:grid-cols-2">
          <Reveal>
            <h2 className="text-[clamp(32px,4.5vw,50px)] font-black leading-tight">
              یک عدد، یک نگاه
            </h2>
            <p className="mt-4 max-w-md text-lg text-muted">
              دیگر لازم نیست موجودی‌تان را از چند جا جمع کنید. امین همه‌چیز را در یک صفحه نشان
              می‌دهد.
            </p>
          </Reveal>
          <Reveal delay={120}>
            <BalanceDemo />
          </Reveal>
        </div>
      </section>

      <section className="py-24">
        <div className="mx-auto max-w-6xl px-6">
          <Reveal>
            <h2 className="mb-12 text-[clamp(32px,4.5vw,50px)] font-black leading-tight">
              هر کاری با پولتان دارید
            </h2>
          </Reveal>
          <div className="grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f, i) => (
              <Reveal key={f.t} delay={i * 70}>
                <span className="mb-3 grid size-13 place-items-center rounded-full bg-lapis-soft text-lapis">
                  <f.icon width={24} height={24} />
                </span>
                <h3 className="text-xl font-extrabold">{f.t}</h3>
                <p className="mt-1 text-muted">{f.d}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-sheet py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 md:grid-cols-2">
          <Reveal className="md:order-2">
            <h2 className="text-[clamp(32px,4.5vw,50px)] font-black leading-tight">
              اول می‌بینید، بعد تأیید می‌کنید
            </h2>
            <p className="mt-4 max-w-md text-lg text-muted">
              کارمزد، قفل و شرایط برداشت هر کار پیش از تأیید جلوی چشمتان است؛ به زبان ساده.
            </p>
          </Reveal>
          <Before />
        </div>
      </section>

      <section className="py-24">
        <div className="mx-auto max-w-4xl px-6">
          <Reveal>
            <h2 className="mb-12 text-center text-[clamp(32px,4.5vw,50px)] font-black leading-tight">
              شروعش سه قدم است
            </h2>
          </Reveal>
          <ol className="grid gap-10 md:grid-cols-3">
            {steps.map((s, i) => (
              <Reveal key={s.t} delay={i * 130} className="text-center">
                <span className="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-lapis text-2xl font-black text-white">
                  {fa(i + 1)}
                </span>
                <h3 className="text-xl font-extrabold">{s.t}</h3>
                <p className="mt-1 text-muted">{s.d}</p>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      <section className="on-dark relative overflow-hidden bg-lapis py-28 text-center text-white">
        <Tiles />
        <Reveal className="relative px-6">
          <div className="mb-5 flex justify-center">
            <Mark size={64} light spin />
          </div>
          <h2 className="text-[clamp(36px,5.5vw,62px)] font-black leading-tight">
            حساب امین خود را بسازید
          </h2>
          <Link
            href={cta}
            className="press mt-8 inline-flex min-h-14 items-center rounded-full bg-white px-9 text-lg font-extrabold text-lapis-deep"
          >
            {ctaLabel}
          </Link>
        </Reveal>
      </section>
      <footer className="py-6 text-center text-sm text-muted">امین</footer>
    </div>
  );
}
