import type { ReactNode } from "react";
import AppShell from "@/features/shell/AppShell";

/** Everything behind sign-in: top bar, tabs, account menu. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
