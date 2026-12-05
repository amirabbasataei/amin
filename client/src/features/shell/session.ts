"use client";
import { createContext, useContext } from "react";
import type { Me } from "@/lib/api/types";
import { isolateLtr, maskPhone } from "@/lib/format";

/** The signed-in customer and the way out, for everything inside `AppShell`. */
export interface Session {
  me: Me;
  signOut: () => void;
  signingOut: boolean;
}

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession must be used inside AppShell");
  return session;
}

/**
 * The verified name when there is one, otherwise the masked mobile number, isolated left-to-right: without
 * that the mask splits the digits into runs that a right-to-left line shows in the wrong order.
 */
export const displayName = (me: Me): string => me.fullName ?? isolateLtr(maskPhone(me.phone));
