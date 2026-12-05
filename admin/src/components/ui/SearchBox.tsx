"use client";
import { useId, useState } from "react";
import { cx } from "@/lib/cx";
import { Button } from "./Button";

/**
 * A one-line search form. The text is handed to `onSearch` and never put in the address bar here: what
 * staff type is often a customer's number.
 */
export function SearchBox({
  label,
  placeholder,
  submitLabel,
  initial = "",
  clearOnSubmit = false,
  onSearch,
  className,
}: {
  label: string;
  placeholder?: string;
  submitLabel: string;
  initial?: string;
  clearOnSubmit?: boolean;
  onSearch: (text: string) => void;
  className?: string;
}) {
  const id = useId();
  const [text, setText] = useState(initial);
  return (
    <form
      role="search"
      aria-label={label}
      className={cx("flex items-center gap-2", className)}
      onSubmit={(e) => {
        e.preventDefault();
        const value = text.trim();
        if (!value) return;
        onSearch(value);
        if (clearOnSubmit) setText("");
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        maxLength={80}
        className="min-h-9 w-full min-w-0 rounded-md border border-line bg-paper px-3 text-ink placeholder:text-muted"
      />
      <Button type="submit" variant="secondary">
        {submitLabel}
      </Button>
    </form>
  );
}
