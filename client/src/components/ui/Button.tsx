import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps } from "react";

const variants = {
  primary: "bg-lapis text-white hover:bg-lapis-deep",
  ghost: "bg-lapis-soft text-lapis-deep hover:bg-line",
  danger: "bg-bad text-white",
};
export type ButtonVariant = keyof typeof variants;

const base =
  "press inline-flex min-h-13 items-center justify-center gap-2 rounded-full px-6 py-2 text-[15px] font-semibold disabled:cursor-not-allowed disabled:opacity-35";

export function Button({
  variant = "primary",
  className = "",
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return <button type="button" {...p} className={`${base} ${variants[variant]} ${className}`} />;
}

export function LinkButton({
  variant = "primary",
  className = "",
  ...p
}: ComponentProps<typeof Link> & { variant?: ButtonVariant }) {
  return <Link {...p} className={`${base} ${variants[variant]} ${className}`} />;
}

/** Quiet text-only button, for secondary actions such as "change number". */
export function TextButton({ className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={`text-sm text-muted ${className}`} />;
}

/** Round icon-only button; the accessible name is required. */
export function IconButton({
  label,
  className = "",
  ...p
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & { label: string }) {
  return (
    <button
      type="button"
      {...p}
      aria-label={label}
      className={`press grid place-items-center rounded-full ${className}`}
    />
  );
}
