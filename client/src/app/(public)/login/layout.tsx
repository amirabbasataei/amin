import type { ReactNode } from "react";
import { LoginGate } from "@/features/auth/LoginGate";

export default function LoginLayout({ children }: { children: ReactNode }) {
  return <LoginGate>{children}</LoginGate>;
}
