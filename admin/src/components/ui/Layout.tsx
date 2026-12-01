import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

/** The page title row. Exactly one per page: it renders the page's `<h1>`. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-extrabold text-ink">{title}</h1>
        {description ? <p className="mt-1 max-w-3xl text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Card({
  title,
  children,
  className,
  as: Heading = "h2",
}: {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
  as?: "h2" | "h3";
}) {
  return (
    <section className={cx("rounded-lg border border-line bg-paper p-4", className)}>
      {title ? <Heading className="mb-3 text-base font-bold text-ink">{title}</Heading> : null}
      {children}
    </section>
  );
}

/** Label and value pairs as a description list. */
export function KeyValue({ items }: { items: readonly { label: ReactNode; value: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2">
      {items.map((item, i) => (
        <div key={i} className="contents">
          <dt className="text-muted">{item.label}</dt>
          <dd className="font-semibold text-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const tones = {
  info: "bg-lapis-soft text-lapis-deep",
  good: "bg-good-soft text-good",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
} as const;

/** An inline notice. `bad` is announced immediately (role alert); the others politely. */
export function Banner({
  tone = "info",
  children,
  className,
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "bad" ? "alert" : "status"}
      className={cx("rounded-md px-3 py-2 font-medium", tones[tone], className)}
    >
      {children}
    </div>
  );
}

export function Spinner({ label }: { label: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-muted">
      <span
        aria-hidden="true"
        className="size-4 animate-spin rounded-full border-2 border-line border-t-lapis"
      />
      {label}
    </span>
  );
}
