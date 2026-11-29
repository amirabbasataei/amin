import type { ReactNode } from "react";

/** Soft rounded surface; replaces the old `Sheet`. */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-3xl bg-sheet p-5 ${className}`}>{children}</div>;
}
