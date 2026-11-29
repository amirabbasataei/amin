"use client";
import Link from "next/link";
import {
  Children,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

/** ریل ورق‌خور: با کشیدن انگشت یا موس بین کارت‌ها جابه‌جا می‌شود */
export default function Deck({
  title,
  action,
  all,
  width,
  mobileWidth,
  children,
}: {
  title: string;
  action?: ReactNode;
  all?: string;
  width: number;
  mobileWidth: number;
  children: ReactNode;
}) {
  const items = Children.toArray(children);
  const ref = useRef<HTMLUListElement>(null);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const [active, setActive] = useState(0);
  const [dragging, setDragging] = useState(false);
  const suppress = useRef(false);

  const nearest = useCallback(() => {
    const el = ref.current;
    if (!el) return 0;
    const c = el.getBoundingClientRect();
    const mid = c.left + c.width / 2;
    let best = 0,
      dist = Infinity;
    [...el.children].forEach((n, i) => {
      const r = n.getBoundingClientRect();
      const d = Math.abs(r.left + r.width / 2 - mid);
      if (d < dist) {
        dist = d;
        best = i;
      }
    });
    return best;
  }, []);
  const sync = useCallback(() => setActive(nearest()), [nearest]);
  useEffect(() => {
    sync();
  }, [sync, items.length]);

  // A drag must not turn into a click on the card under the pointer, and the browser's native
  // image/link drag must not start. Both need capture-phase native listeners.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const swallow = (e: MouseEvent) => {
      if (suppress.current || drag.current?.moved) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const noNativeDrag = (e: DragEvent) => e.preventDefault();
    el.addEventListener("click", swallow, true);
    el.addEventListener("dragstart", noNativeDrag);
    return () => {
      el.removeEventListener("click", swallow, true);
      el.removeEventListener("dragstart", noNativeDrag);
    };
  }, []);

  const go = (i: number) => {
    const n = ref.current?.children[Math.max(0, Math.min(items.length - 1, i))] as
      HTMLElement | undefined;
    n?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  };

  const down = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse" || e.button !== 0) return;
    drag.current = { x: e.clientX, left: el.scrollLeft, moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    const el = ref.current;
    if (!d || !el) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) > 6) {
      d.moved = true;
      setDragging(true);
    }
    if (d.moved) el.scrollLeft = d.left - dx;
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) {
      suppress.current = true;
      setTimeout(() => {
        suppress.current = false;
      }, 0);
      setDragging(false);
      requestAnimationFrame(() => go(nearest()));
    }
  };

  return (
    <section className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold">{title}</h2>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1" role="group" aria-label={title}>
            {items.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-current={i === active}
                aria-label={`مورد ${i + 1}`}
                onClick={() => go(i)}
                className="grid h-6 place-items-center"
              >
                <span
                  className={`block h-1.5 rounded-full transition-all duration-300 ${i === active ? "w-5 bg-lapis" : "w-1.5 bg-line"}`}
                />
              </button>
            ))}
          </div>
          {action}
          {all && (
            <Link href={all} className="text-sm font-semibold text-lapis">
              مشاهده‌ی همه
            </Link>
          )}
        </div>
      </div>
      <ul
        ref={ref}
        onScroll={sync}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        className={`deck no-bar -mx-5 flex gap-4 overflow-x-auto pb-4 pt-3 md:mx-0 ${dragging ? "cursor-grabbing select-none" : "snap-x snap-mandatory md:cursor-grab"}`}
        style={{ "--wd": `${width}px`, "--wm": `${mobileWidth}px` } as CSSProperties}
      >
        {items.map((child, i) => (
          <li
            key={i}
            className={`deck-item shrink-0 snap-center ${i === active ? "deck-active" : ""}`}
          >
            {child}
          </li>
        ))}
      </ul>
    </section>
  );
}
