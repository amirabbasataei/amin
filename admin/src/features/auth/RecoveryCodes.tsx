"use client";
import { useMemo, useState } from "react";
import { Button, Ltr } from "@/components/ui";
import { t } from "@/copy/fa";

/**
 * The ten single-use recovery codes, shown once. They live in component state only (never storage, never
 * the URL); the person can copy them or save them as a text file, and is asked to confirm they did.
 */
export function RecoveryCodes({ codes }: { codes: readonly string[] }) {
  const [copied, setCopied] = useState(false);
  const text = codes.join("\n");
  const fileUrl = useMemo(
    () => URL.createObjectURL(new Blob([`${text}\n`], { type: "text/plain" })),
    [text],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false); // clipboard blocked: the codes are still on screen
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <ul
        aria-label={t.enroll.codesTitle}
        className="grid grid-cols-2 gap-2 rounded-md border border-line bg-sheet p-3 font-mono"
      >
        {codes.map((c) => (
          <li key={c}>
            <Ltr>{c}</Ltr>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={copy}>
          {copied ? t.copied : t.copy}
        </Button>
        <a
          href={fileUrl}
          download="amin-recovery-codes.txt"
          className="inline-flex min-h-9 items-center rounded-md border border-line px-4 font-semibold text-ink hover:bg-sheet"
        >
          {t.enroll.saveFile}
        </a>
      </div>
    </div>
  );
}
