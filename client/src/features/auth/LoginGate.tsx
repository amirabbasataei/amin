"use client";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Splash } from "@/features/shell/Splash";
import { useMe } from "./hooks";

/** Login page wrapper: splash until the API says who this is, then bounce signed-in customers home. */
export function LoginGate({ children }: { children: ReactNode }) {
  // No refetch on focus: someone who switches to their SMS app and back must keep the form they filled in.
  const me = useMe({ refetchOnWindowFocus: false });
  const router = useRouter();
  const signedIn = !!me.data;
  useEffect(() => {
    if (signedIn) router.replace("/home");
  }, [signedIn, router]);
  // Only the first answer is waited for; "nobody" (401) or no answer at all both show the form.
  if (!me.isFetched || signedIn) return <Splash />;
  return <>{children}</>;
}
