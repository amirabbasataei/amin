import type { ReactNode } from "react";
import { Button, Card, KeyValueList, type KeyValue } from "@/components/ui";

/** پیش‌فاکتور: همه‌ی شرایط پیش از تأیید دیده می‌شود */
export function Invoice({
  title,
  rows,
  terms,
  confirm,
  busy = false,
  onConfirm,
  onBack,
}: {
  title: string;
  rows: KeyValue[];
  terms?: string[];
  confirm: ReactNode;
  /** A submit is in flight: the confirm button is disabled so it cannot be sent twice. */
  busy?: boolean;
  onConfirm: () => void;
  onBack: () => void;
}) {
  return (
    <Card className="sheet-in">
      <h2 className="mb-2 text-lg font-bold">{title}</h2>
      <KeyValueList rows={rows} />
      {terms && terms.some((t) => t.trim()) && (
        <ul className="mt-3 rounded-2xl bg-white p-4 text-sm leading-7">
          {terms
            .filter((t) => t.trim())
            .map((t) => (
              <li key={t}>{t}</li>
            ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={onConfirm} disabled={busy} className="flex-1">
          {confirm}
        </Button>
        <Button variant="ghost" onClick={onBack}>
          ویرایش
        </Button>
      </div>
    </Card>
  );
}
