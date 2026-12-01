"use client";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { problemMessage } from "@/copy/problem-messages";
import { t } from "@/copy/fa";
import { Button, Dialog, TextField } from "@/components/ui";
import { isApiError } from "@/lib/api/problem";
import { useReauthRequest } from "./hooks";

type Run = <T>(action: () => Promise<T>) => Promise<T>;
const ReauthContext = createContext<Run | null>(null);

/**
 * Sensitive routes answer `REAUTH_REQUIRED` until the member proves possession of the authenticator again.
 * `useWithReauth()` returns a runner: it calls the action, and on that answer asks for a fresh code in a
 * dialog, opens the window and repeats the action once. If the dialog is dismissed the original error is
 * thrown. The action must be safe to repeat (it reuses the same idempotency key).
 */
export function ReauthProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const settle = useRef<((ok: boolean) => void) | null>(null);
  const reauth = useReauthRequest();

  const ask = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        settle.current = resolve;
        setCode("");
        setError(null);
        setOpen(true);
      }),
    [],
  );

  const finish = (ok: boolean) => {
    setOpen(false);
    settle.current?.(ok);
    settle.current = null;
  };

  const run = useCallback<Run>(
    async (action) => {
      try {
        return await action();
      } catch (e) {
        if (isApiError(e) && e.code === "REAUTH_REQUIRED" && (await ask())) return action();
        throw e;
      }
    },
    [ask],
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await reauth.mutateAsync(code.trim());
      finish(true);
    } catch (err) {
      setError(problemMessage(err));
    }
  };

  const value = useMemo(() => run, [run]);

  return (
    <ReauthContext.Provider value={value}>
      {children}
      <Dialog open={open} onClose={() => finish(false)} title={t.reauth.title}>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <p className="text-muted">{t.reauth.intro}</p>
          <TextField
            label={t.reauth.code}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode="text"
            autoComplete="one-time-code"
            dir="ltr"
            required
            error={error}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => finish(false)}>
              {t.cancel}
            </Button>
            <Button type="submit" loading={reauth.isPending} disabled={code.trim().length < 6}>
              {t.reauth.submit}
            </Button>
          </div>
        </form>
      </Dialog>
    </ReauthContext.Provider>
  );
}

export function useWithReauth(): Run {
  const run = useContext(ReauthContext);
  if (!run) throw new Error("useWithReauth needs a ReauthProvider");
  return run;
}
