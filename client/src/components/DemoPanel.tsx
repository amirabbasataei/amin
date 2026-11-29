"use client";
import { useWallet } from "@/lib/store";
import type { KycLevel, MigrationStage } from "@/lib/types";
import { inputCls, Button } from "./ui";
import * as Ic from "./Icons";

const stages: [MigrationStage, string][] = [
  ["done", "انتقال انجام شده (امین مرجع است)"],
  ["display", "نمایشی (مرجع امیان)"],
  ["scheduled", "زمان انتقال اعلام شده"],
  ["moving", "در حال انتقال"],
  ["rolledback", "مغایرت، برگشت به امیان"],
  ["verify", "گزارش تأیید"],
];

function Toggle({ label, on, set }: { label: string; on: boolean; set: (b: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 py-2 text-sm">
      {label}
      <input
        type="checkbox"
        className="size-5 accent-[var(--color-lapis)]"
        checked={on}
        onChange={(e) => set(e.target.checked)}
      />
    </label>
  );
}

export default function DemoPanel({ onClose }: { onClose: () => void }) {
  const { state, setScenario, setMigration, setKyc, reset, settlePending } = useWallet();
  const s = state.scenario;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/40 " onClick={onClose}>
      <aside
        aria-label="سناریوهای نمایشی"
        className="sheet-in h-full w-[min(360px,100%)] overflow-y-auto bg-sheet p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-lg font-bold">سناریوهای نمایشی</h2>
          <button aria-label="بستن" onClick={onClose} className="p-2">
            <Ic.Close />
          </button>
        </div>
        <p className="mb-4 text-sm text-muted">
          برای دیدن حالت‌های استثنای سفر مشتری. این پنل در نسخه‌ی واقعی نیست.
        </p>

        <label className="mb-3 block text-sm font-semibold">
          مرحله‌ی مهاجرت امیان
          <select
            className={`${inputCls} mt-1 font-normal`}
            value={state.migration}
            onChange={(e) => setMigration(e.target.value as MigrationStage)}
          >
            {stages.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
            {!stages.some(([v]) => v === state.migration) && (
              <option value={state.migration}>آشنایی و اتصال هویت</option>
            )}
          </select>
        </label>
        <label className="mb-3 block text-sm font-semibold">
          سطح احراز هویت
          <select
            className={`${inputCls} mt-1 font-normal`}
            value={state.kyc}
            onChange={(e) => setKyc(Number(e.target.value) as KycLevel)}
          >
            <option value={1}>پایه</option>
            <option value={2}>میانی</option>
            <option value={3}>کامل</option>
          </select>
        </label>
        <label className="mb-3 block text-sm font-semibold">
          نتیجه‌ی درگاه
          <select
            className={`${inputCls} mt-1 font-normal`}
            value={s.gateway}
            onChange={(e) => setScenario({ gateway: e.target.value as typeof s.gateway })}
          >
            <option value="ok">موفق</option>
            <option value="pending">نامشخص</option>
            <option value="fail">ناموفق</option>
          </select>
        </label>
        <div className="divide-y divide-line">
          <Toggle
            label="برداشت بانکی برگشت بخورد"
            on={s.bounceWithdraw}
            set={(b) => setScenario({ bounceWithdraw: b })}
          />
          <Toggle
            label="موجودی جیب اصلی مسدود شود"
            on={s.frozen}
            set={(b) => setScenario({ frozen: b })}
          />
          <Toggle
            label="امیان از دسترس خارج شود"
            on={s.amianDown}
            set={(b) => setScenario({ amianDown: b })}
          />
          <Toggle
            label="کریمان از دسترس خارج شود"
            on={s.qatrehDown}
            set={(b) => setScenario({ qatrehDown: b })}
          />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="ghost" onClick={settlePending}>
            تأیید شارژهای معلق
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              reset();
              onClose();
            }}
          >
            بازنشانی داده‌ها
          </Button>
        </div>
      </aside>
    </div>
  );
}
