"use client";
import { QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { makeQueryClient } from "@/lib/api/query";
import { dropLegacyStorage } from "@/lib/legacy-storage";

/** App-wide client state: the server cache (in memory only). */
export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(makeQueryClient);
  useEffect(dropLegacyStorage, []);
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
