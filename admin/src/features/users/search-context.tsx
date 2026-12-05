"use client";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

interface UserSearch {
  /** What is being searched for; empty shows the newest customers. */
  term: string;
  setTerm: (term: string) => void;
}

const Context = createContext<UserSearch | null>(null);

/**
 * The customer search term, shared between the box in the top bar and the users screen. It is kept in memory
 * only: a mobile number or a national ID must not end up in the address bar, the browser history or a log.
 * It is gone with the shell (sign-out, lost session).
 */
export function UserSearchProvider({ children }: { children: ReactNode }) {
  const [term, setTerm] = useState("");
  const value = useMemo(() => ({ term, setTerm }), [term]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useUserSearch(): UserSearch {
  const value = useContext(Context);
  if (!value) throw new Error("useUserSearch needs a UserSearchProvider");
  return value;
}
