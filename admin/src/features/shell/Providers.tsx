"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ToastProvider } from "@/components/ui";
import { ReauthProvider } from "@/features/auth/Reauth";
import { ApiError } from "@/lib/api/problem";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // A refused or failed answer is the answer: retry only when the network itself failed.
        retry: (count, error) => !(error instanceof ApiError) && count < 2,
        staleTime: 15_000,
        // Coming back to the tab re-checks the session and the role. There is deliberately no polling:
        // every request renews the 15-minute idle timer, so a timer would keep an abandoned session alive.
        refetchOnWindowFocus: true,
      },
      // A money or staff mutation is never repeated automatically.
      mutations: { retry: false },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ReauthProvider>{children}</ReauthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
