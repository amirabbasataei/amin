"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { t } from "@/copy/fa";

/**
 * Modal built on the native `<dialog>`: the browser provides the focus trap, `aria-modal` semantics, Escape
 * to close and focus restoration. Clicking the backdrop also closes it. `onClose` must set `open` to false.
 * Children are only mounted while open, so a form inside always starts empty.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  const titleId = useId();
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const backdrop = (e: MouseEvent) => {
      if (e.target === d) close.current();
    };
    d.addEventListener("click", backdrop);
    return () => d.removeEventListener("click", backdrop);
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border border-line bg-paper p-0 text-ink shadow-xl backdrop:bg-ink/40"
    >
      {open ? (
        <div className="flex max-h-[85dvh] flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <h2 id={titleId} className="text-base font-bold">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="grid size-8 place-items-center rounded-md text-muted hover:bg-sheet"
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>
          <div className="overflow-y-auto px-4 py-4">{children}</div>
          {footer ? (
            <div className="flex justify-end gap-2 border-t border-line px-4 py-3">{footer}</div>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}
