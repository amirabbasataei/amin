import Link from "next/link";
import type { ComponentType, SVGProps } from "react";
import * as Ic from "../Icons";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

/**
 * Icon + label action. `tile` is the card used on asset and pocket pages; `round` is the
 * circle used on the dark home header. Give `href` for a link or `onClick` for a button;
 * `disabled` (a reason shown as a tooltip) renders an inert, locked tile.
 */
export function ActionTile({
  label,
  icon: I,
  href,
  onClick,
  disabled,
  variant = "tile",
  tone = "solid",
  primary = false,
}: {
  label: string;
  icon: Icon;
  href?: string;
  onClick?: () => void;
  disabled?: string;
  variant?: "tile" | "round";
  tone?: "solid" | "soft";
  primary?: boolean;
}) {
  if (variant === "round") {
    const inner = (
      <>
        <span
          className={`grid size-12 place-items-center rounded-full md:size-13 ${primary ? "bg-white text-lapis" : "bg-white/18 text-white"}`}
        >
          <I width={22} height={22} />
        </span>
        <span className="text-[13px] font-semibold">{label}</span>
      </>
    );
    const cls = "press flex flex-col items-center gap-1";
    return href ? (
      <Link href={href} className={cls}>
        {inner}
      </Link>
    ) : (
      <button type="button" onClick={onClick} className={cls}>
        {inner}
      </button>
    );
  }

  const inner = (
    <>
      <span
        className={`grid size-11 place-items-center rounded-full ${disabled ? "bg-line text-muted" : tone === "soft" ? "bg-lapis-soft text-lapis-deep" : "bg-lapis text-white"}`}
      >
        {disabled ? <Ic.Lock /> : <I />}
      </span>
      {label}
    </>
  );
  const cls =
    "flex flex-1 flex-col items-center gap-1.5 rounded-3xl bg-sheet py-3 text-sm font-bold";
  if (disabled || (!href && !onClick))
    return (
      <span title={disabled} aria-disabled className={`${cls} text-muted`}>
        {inner}
      </span>
    );
  return href ? (
    <Link href={href} className={`press ${cls}`}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={`press ${cls}`}>
      {inner}
    </button>
  );
}
