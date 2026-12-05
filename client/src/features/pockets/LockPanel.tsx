"use client";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Banner, Button } from "@/components/ui";
import { StepUpCancelled, useStepUp } from "@/features/auth/use-step-up";
import { problemText } from "@/features/errors/problem-text";
import type { Pocket } from "@/lib/api/types";
import { fa, formatJalali } from "@/lib/format";
import { useIntentKey } from "@/lib/use-intent-key";
import { lockPocket, useRefreshPockets } from "./api";

const MONTHS = [3, 6, 12];
const MONTH_MS = 30 * 864e5;

/** `months` after the lock already in force, or after now: the date offered to the customer. */
const proposedEnd = (lockedUntil: string | null, months: number): string =>
  new Date((lockedUntil ? Date.parse(lockedUntil) : Date.now()) + months * MONTH_MS).toISOString();

/**
 * Locking a goal pocket: pick a length, read the end date, confirm. The date is only a proposal made on this
 * device; the server checks it against its own clock and the lock already in force, and it cannot be undone.
 */
export function LockPanel({ pocket, onDone }: { pocket: Pocket; onDone: () => void }) {
  const [until, setUntil] = useState<string | null>(null);
  const stepUp = useStepUp();
  const intent = useIntentKey();
  const refresh = useRefreshPockets();
  const lock = useMutation({
    // The same date and key are sent again after the step-up, so it is one request in the server's eyes.
    mutationFn: (end: string) =>
      stepUp.run(() => lockPocket(pocket.id, end, intent.keyFor({ id: pocket.id, end }))),
    onSuccess: async () => {
      intent.done();
      await refresh();
      onDone();
    },
  });

  const propose = (months: number) => {
    lock.reset();
    setUntil(proposedEnd(pocket.lockedUntil, months));
  };

  return (
    <div className="mt-3">
      {lock.isError && !(lock.error instanceof StepUpCancelled) && (
        <div role="alert">
          <Banner tone="bad">{problemText(lock.error)}</Banner>
        </div>
      )}
      {until === null ? (
        <Banner
          tone="warn"
          action={
            <div className="flex flex-wrap gap-2">
              {MONTHS.map((m) => (
                <Button key={m} variant="ghost" onClick={() => propose(m)}>
                  {fa(m)} ماه
                </Button>
              ))}
            </div>
          }
        >
          {pocket.lockedUntil ? "قفل چند ماه بیشتر شود؟" : "جیب چند ماه قفل شود؟"}
        </Banner>
      ) : (
        <Banner
          tone="warn"
          action={
            <div className="flex flex-wrap gap-2">
              <Button disabled={lock.isPending} onClick={() => lock.mutate(until)}>
                تأیید و قفل
              </Button>
              <Button variant="ghost" disabled={lock.isPending} onClick={() => setUntil(null)}>
                تغییر مدت
              </Button>
            </div>
          }
        >
          تا <b>{formatJalali(until)}</b> نمی‌توانید از این جیب برداشت کنید. این قفل برگشت‌پذیر
          نیست.
        </Banner>
      )}
      {stepUp.dialog}
    </div>
  );
}
