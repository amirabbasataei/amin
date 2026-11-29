import Link from "next/link";
import type { ReactNode } from "react";
import * as Ic from "../Icons";

export const Page = ({ children, wide = false }: { children: ReactNode; wide?: boolean }) => (
  <main className={`mx-auto w-full px-5 py-6 md:py-10 ${wide ? "max-w-4xl" : "max-w-md"}`}>
    {children}
  </main>
);

export function PageHead({
  title,
  sub,
  back,
  action,
}: {
  title: string;
  sub?: string;
  back?: string;
  action?: ReactNode;
}) {
  return (
    <header className="mb-7">
      {back && (
        <Link
          href={back}
          aria-label="بازگشت"
          className="press mb-3 -ms-2 grid size-11 place-items-center rounded-full text-ink hover:bg-lapis-soft"
        >
          <Ic.Back />
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-extrabold leading-tight">{title}</h1>
        {action}
      </div>
      {sub && <p className="mt-1.5 text-muted">{sub}</p>}
    </header>
  );
}

export function Section({
  title,
  action,
  children,
  className = "",
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`mb-8 ${className}`}>
      {title && (
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-bold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Empty({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="rounded-3xl bg-sheet p-8 text-center text-muted">
      <p className="mb-3">{title}</p>
      {action}
    </div>
  );
}
