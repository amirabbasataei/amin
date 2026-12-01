import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { ToastProvider } from "@/components/ui";
import { ReauthProvider } from "@/features/auth/Reauth";
import { api } from "@/lib/api/client";

/** Renders with the same providers as the app, on a fresh query cache that never retries. */
export function renderApp(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 0 }, mutations: { retry: false } },
  });
  api.clearCsrfToken();
  api.setSessionLostHandler(null);
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <ReauthProvider>{ui}</ReauthProvider>
        </ToastProvider>
      </QueryClientProvider>,
    ),
  };
}
