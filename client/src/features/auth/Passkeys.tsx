"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Banner, Button, ListRow } from "@/components/ui";
import { Loaded } from "@/features/errors/QueryState";
import { formatJalali } from "@/lib/format";
import { useIntentKey } from "@/lib/use-intent-key";
import { fetchPasskeys, passkeyApi, removePasskey } from "./api";
import { authProblemText } from "./auth-problems";
import { passkeysSupported, registerPasskey } from "./passkey";
import { StepUpCancelled, useStepUp } from "./use-step-up";

const passkeyKey = ["passkeys"] as const;

/** The account's passkeys. Adding and removing both need a fresh proof of identity (the server's rule). */
export function Passkeys() {
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: passkeyKey,
    queryFn: async () => (await fetchPasskeys()).passkeys,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: passkeyKey });
  const stepUp = useStepUp();
  const removeIntent = useIntentKey();
  const add = useMutation({
    // After a step-up the ceremony starts over with a new challenge.
    mutationFn: () => stepUp.run(() => registerPasskey(passkeyApi)),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => stepUp.run(() => removePasskey(id, removeIntent.keyFor({ id }))),
    onSuccess: async () => {
      removeIntent.done();
      await refresh();
    },
  });
  const failed = [add.error, remove.error].find((e) => e && !(e instanceof StepUpCancelled));

  return (
    <>
      {failed && (
        <div role="alert">
          <Banner tone="bad">{authProblemText(failed)}</Banner>
        </div>
      )}
      <Loaded queries={{ list }}>
        {(data) =>
          data.list.length ? (
            data.list.map((p) => (
              <ListRow key={p.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0">
                  <b className="block truncate">{p.name}</b>
                  <span className="block text-[13px] text-muted">
                    اضافه‌شده در {formatJalali(p.createdAt)}
                    {p.lastUsedAt && `؛ آخرین ورود ${formatJalali(p.lastUsedAt)}`}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  disabled={remove.isPending}
                  onClick={() => {
                    add.reset();
                    remove.mutate(p.id);
                  }}
                >
                  حذف
                </Button>
              </ListRow>
            ))
          ) : (
            <p className="text-sm text-muted">هنوز دستگاهی اضافه نشده است.</p>
          )
        }
      </Loaded>
      {passkeysSupported() && (
        <Button
          variant="ghost"
          className="mt-3"
          disabled={add.isPending}
          onClick={() => {
            remove.reset();
            add.mutate();
          }}
        >
          افزودن این دستگاه
        </Button>
      )}
      {stepUp.dialog}
    </>
  );
}
