import type { ReactNode } from "react";
import { Button, Card, KeyValueList, type KeyValue } from "@/components/ui";

/** پیش‌فاکتور: همه‌ی شرایط پیش از تأیید دیده می‌شود */
export function Invoice({
  title,
  rows,
  terms,
  confirm,
  onConfirm,
  onBack,
}: {
  title: string;
  rows: KeyValue[];
  terms?: string[];
  confirm: ReactNode;
  onConfirm: () => void;
  onBack: () => void;
}) {
  return (
    <Card className="sheet-in">
      <h2 className="mb-2 text-lg font-bold">{title}</h2>
      <KeyValueList rows={rows} />
      {terms && terms.length > 0 && (
        <ul className="mt-3 rounded-2xl bg-white p-4 text-sm leading-7">
          {terms.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={onConfirm} className="flex-1">
          {confirm}
        </Button>
        <Button variant="ghost" onClick={onBack}>
          ویرایش
        </Button>
      </div>
    </Card>
  );
}
