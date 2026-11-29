import { Button, LinkButton } from "@/components/ui";
import type { Problem } from "@/lib/problem";
import { safeHref } from "@/lib/safe-href";
import { problemMessage } from "./problem-messages";

/** قالب ثابت خطا در سفر مشتری: پول کجاست، چه شده، قدم بعدی */
export function Blocker({ problem, onBack }: { problem: Problem; onBack?: () => void }) {
  const block = problemMessage(problem);
  return (
    <div className="sheet-in rounded-3xl bg-sheet p-5" role="alert">
      <h2 className="mb-2 text-xl font-extrabold">{block.title}</h2>
      <dl className="text-[15px]">
        <div className="border-t border-line py-2.5">
          <dt className="text-sm text-muted">پول شما الان کجاست</dt>
          <dd className="font-medium">{block.where}</dd>
        </div>
        <div className="border-t border-line py-2.5">
          <dt className="text-sm text-muted">چه اتفاقی افتاده</dt>
          <dd className="font-medium">{block.what}</dd>
        </div>
        <div className="border-t border-line py-2.5">
          <dt className="text-sm text-muted">قدم بعدی</dt>
          <dd className="font-medium">{block.next}</dd>
        </div>
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        {block.action && (
          <LinkButton href={safeHref(block.action.href)}>{block.action.label}</LinkButton>
        )}
        {onBack && (
          <Button variant="ghost" onClick={onBack}>
            تغییر اطلاعات
          </Button>
        )}
      </div>
    </div>
  );
}
