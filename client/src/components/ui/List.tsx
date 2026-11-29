import type { ReactNode } from "react";

/** A row in a divided list: a rule above every row except the first. */
export function ListRow({
  as: Tag = "div",
  roomy = false,
  className = "",
  children,
}: {
  as?: "div" | "li";
  roomy?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag
      className={`border-t border-line first:border-t-0 ${roomy ? "py-3" : "py-2.5"} ${className}`}
    >
      {children}
    </Tag>
  );
}

export type KeyValue = { k: string; v: ReactNode; strong?: boolean };

/** Label / value rows (invoice, receipt, details). Replaces the old `Rows`. */
export function KeyValueList({ rows }: { rows: KeyValue[] }) {
  return (
    <dl>
      {rows.map((r, i) => (
        <div
          key={r.k}
          className={`flex items-baseline justify-between gap-4 py-2.5 ${i ? "border-t border-line" : ""}`}
        >
          <dt className="text-sm text-muted">{r.k}</dt>
          <dd className={`text-end ${r.strong ? "text-lg font-bold" : "font-medium"}`}>{r.v}</dd>
        </div>
      ))}
    </dl>
  );
}
