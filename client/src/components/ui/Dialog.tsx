"use client";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * Modal built on the native `<dialog>`: the browser provides the focus trap, `aria-modal`
 * semantics, Escape to close and focus restoration. Clicking the backdrop also closes it.
 * `onClose` must set `open` to false.
 */
export function Dialog({
  open,
  onClose,
  label,
  placement = "center",
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  placement?: "center" | "bottom";
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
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
      aria-label={label}
      onClose={onClose}
      className={`m-0 h-dvh max-h-none w-full max-w-none border-0 bg-ink/40 text-ink backdrop:bg-transparent open:flex ${placement === "bottom" ? "items-end p-0" : "items-center justify-center p-5"}`}
    >
      {open && children}
    </dialog>
  );
}

/** Bottom sheet for mobile menus and pickers. */
export function Drawer({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onClose={onClose} label={label} placement="bottom">
      <div className="sheet-in w-full rounded-t-[28px] bg-white p-4 pb-8">{children}</div>
    </Dialog>
  );
}
