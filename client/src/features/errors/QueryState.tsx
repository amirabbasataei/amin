"use client";
import type { ReactNode } from "react";
import { Banner, Button, Spinner } from "@/components/ui";
import { isApiError } from "@/lib/api/problem";
import { problemText } from "./problem-text";

/** A read that failed: what happened, the request id support can search for, and another try. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const requestId = isApiError(error) ? error.requestId : undefined;
  return (
    <div role="alert" className="my-3">
      <Banner
        tone="bad"
        action={
          onRetry && (
            <Button variant="ghost" onClick={onRetry}>
              تلاش دوباره
            </Button>
          )
        }
      >
        {problemText(error)}
        {requestId && (
          <span className="block text-[12px]">
            کد پیگیری: <bdi dir="ltr">{requestId}</bdi>
          </span>
        )}
      </Banner>
    </div>
  );
}

interface Readable<T> {
  data: T | undefined;
  error: unknown;
  isFetching: boolean;
  refetch: () => unknown;
}

type DataOf<Q> = { [K in keyof Q]: Q[K] extends Readable<infer T> ? T : never };

/**
 * Renders `children` once every query has data (a failed background refresh keeps showing what is there);
 * until then a spinner, or the error with a retry.
 */
export function Loaded<Q extends Record<string, Readable<unknown>>>({
  queries,
  children,
}: {
  queries: Q;
  children: (data: DataOf<Q>) => ReactNode;
}) {
  const list = Object.entries(queries);
  if (list.every(([, q]) => q.data !== undefined)) {
    return <>{children(Object.fromEntries(list.map(([k, q]) => [k, q.data])) as DataOf<Q>)}</>;
  }
  const failed = list.find(([, q]) => q.data === undefined && q.error && !q.isFetching)?.[1];
  if (failed) {
    return (
      <ErrorState
        error={failed.error}
        onRetry={() => list.forEach(([, q]) => void (q.data === undefined && q.refetch()))}
      />
    );
  }
  return <Spinner label="در حال دریافت" />;
}
