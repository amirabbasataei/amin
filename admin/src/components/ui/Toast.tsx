"use client";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { t } from "@/copy/fa";
import { cx } from "@/lib/cx";

type Tone = "info" | "good" | "bad";
interface ToastItem {
  id: number;
  tone: Tone;
  message: string;
}
interface ToastApi {
  /** `good` and `info` are announced politely, `bad` immediately. */
  notify: (message: string, tone?: Tone) => void;
}

const ToastContext = createContext<ToastApi | null>(null);
const DISMISS_MS = 6000;

const toneClass: Record<Tone, string> = {
  info: "bg-lapis-deep text-white",
  good: "bg-good text-white",
  bad: "bg-bad text-white",
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(1);

  const dismiss = useCallback((id: number) => {
    setItems((list) => list.filter((i) => i.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: Tone = "info") => {
      const id = next.current++;
      setItems((list) => [...list.slice(-3), { id, tone, message }]);
      setTimeout(() => dismiss(id), DISMISS_MS);
    },
    [dismiss],
  );

  const api = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">
        {items.map((i) => (
          <div
            key={i.id}
            role={i.tone === "bad" ? "alert" : "status"}
            className={cx(
              "toast-in pointer-events-auto flex max-w-md items-center gap-3 rounded-lg px-4 py-2.5 shadow-lg",
              toneClass[i.tone],
            )}
          >
            <span>{i.message}</span>
            <button
              type="button"
              onClick={() => dismiss(i.id)}
              aria-label={t.close}
              className="rounded px-1 opacity-80 hover:opacity-100"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast needs a ToastProvider");
  return ctx;
}
