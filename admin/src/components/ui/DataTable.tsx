"use client";
import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

export interface Column<T> {
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Makes the header a sort button. The page owns the sorting (usually the server). */
  sortable?: boolean;
  className?: string;
}

export interface SortState {
  id: string;
  direction: "asc" | "desc";
}

/**
 * A table with its four states in one place: loading (skeleton rows), error, empty and ready. The scroll
 * container is focusable so the keyboard can scroll it, the header sticks, and sort buttons announce
 * `aria-sort`. Server pagination, filters and the cursor live in the page (URL search params), not here.
 */
export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  state = "ready",
  error,
  empty,
  sort,
  onSort,
}: {
  caption: string;
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  state?: "ready" | "loading" | "error";
  error?: ReactNode;
  empty?: ReactNode;
  sort?: SortState;
  onSort?: (id: string) => void;
}) {
  const colSpan = columns.length;
  return (
    <div
      role="region"
      aria-label={caption}
      // A scrollable region must be reachable by keyboard (axe: scrollable-region-focusable).
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      className="max-h-[70dvh] overflow-auto rounded-lg border border-line bg-paper"
    >
      <table className="w-full border-collapse text-start">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 z-10 bg-sheet">
          <tr>
            {columns.map((c) => {
              const active = sort?.id === c.id;
              return (
                <th
                  key={c.id}
                  scope="col"
                  aria-sort={
                    c.sortable
                      ? active
                        ? sort.direction === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                      : undefined
                  }
                  className={cx(
                    "border-b border-line px-3 py-2 text-start font-bold text-ink",
                    c.className,
                  )}
                >
                  {c.sortable && onSort ? (
                    <button
                      type="button"
                      onClick={() => onSort(c.id)}
                      className="inline-flex items-center gap-1 font-bold"
                    >
                      {c.header}
                      <span aria-hidden="true" className="text-muted">
                        {active ? (sort.direction === "asc" ? "▲" : "▼") : "↕"}
                      </span>
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody aria-busy={state === "loading" || undefined}>
          {state === "loading"
            ? Array.from({ length: 5 }, (_, r) => (
                <tr key={r} aria-hidden="true">
                  {columns.map((c) => (
                    <td key={c.id} className="border-b border-line px-3 py-3">
                      <span className="block h-4 w-3/4 animate-pulse rounded bg-sheet" />
                    </td>
                  ))}
                </tr>
              ))
            : null}
          {state === "error" ? (
            <tr>
              <td colSpan={colSpan} className="px-3 py-8 text-center">
                {error}
              </td>
            </tr>
          ) : null}
          {state === "ready" && rows.length === 0 ? (
            <tr>
              <td colSpan={colSpan} className="px-3 py-8 text-center text-muted">
                {empty}
              </td>
            </tr>
          ) : null}
          {state === "ready"
            ? rows.map((row) => (
                <tr key={rowKey(row)} className="hover:bg-sheet/60">
                  {columns.map((c) => (
                    <td
                      key={c.id}
                      className={cx("border-b border-line px-3 py-2.5 align-middle", c.className)}
                    >
                      {c.cell(row)}
                    </td>
                  ))}
                </tr>
              ))
            : null}
        </tbody>
      </table>
    </div>
  );
}
