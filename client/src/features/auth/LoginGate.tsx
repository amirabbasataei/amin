"use client";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useWallet } from "@/lib/store";
import { Splash } from "@/features/shell/Splash";

/** Login page wrapper: splash until the stored state loads, then bounce signed-in users home. */
export function LoginGate({ children }: { children: ReactNode }) {
  const { state, ready } = useWallet();
  const router = useRouter();
  useEffect(() => {
    if (ready && state.signedIn) router.replace("/home");
  }, [ready, state.signedIn, router]);
  if (!ready) return <Splash />;
  return <>{children}</>;
}
