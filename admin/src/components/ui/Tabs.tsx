"use client";
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "@/lib/cx";

export interface TabItem<T extends string> {
  id: T;
  label: ReactNode;
}

/**
 * ARIA tabs with a roving tabindex. Arrow keys follow the reading direction: in RTL the right arrow moves to
 * the previous tab (the one visually on its right). Home/End jump to the ends. Pair with `TabPanel`.
 */
export function Tabs<T extends string>({
  id,
  label,
  value,
  onChange,
  tabs,
}: {
  id: string;
  label: string;
  value: T;
  onChange: (value: T) => void;
  tabs: readonly TabItem<T>[];
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (e: KeyboardEvent<HTMLButtonElement>) => {
    const current = tabs.findIndex((tab) => tab.id === value);
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    let next = current;
    if (e.key === "ArrowRight") next = current + (rtl ? -1 : 1);
    else if (e.key === "ArrowLeft") next = current + (rtl ? 1 : -1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    else return;
    next = (next + tabs.length) % tabs.length;
    e.preventDefault();
    const target = tabs[next];
    if (target) onChange(target.id);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-1 border-b border-line">
      {tabs.map((tab, i) => {
        const selected = tab.id === value;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`${id}-panel-${tab.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={move}
            className={cx(
              "-mb-px min-h-9 border-b-2 px-4 font-semibold",
              selected
                ? "border-lapis text-lapis-deep"
                : "border-transparent text-muted hover:text-ink",
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({
  id,
  tab,
  active,
  children,
}: {
  id: string;
  tab: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={`${id}-panel-${tab}`}
      aria-labelledby={`${id}-tab-${tab}`}
      hidden={!active}
      tabIndex={0}
      className="pt-4"
    >
      {active ? children : null}
    </div>
  );
}
