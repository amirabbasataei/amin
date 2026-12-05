import { QueryClient } from "@tanstack/react-query";
import { isTransient } from "./problem";

/**
 * Server state. A read is retried only when no answer arrived; a refusal is final. A mutation is never
 * retried by itself (the customer decides, with the same idempotency key). Nothing is persisted: the cache
 * lives in memory and `clear()` empties it on sign-out.
 */
export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: true,
        retry: (failures, error) => failures < 2 && isTransient(error),
      },
      mutations: { retry: false },
    },
  });
}
