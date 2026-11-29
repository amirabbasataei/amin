"use client";
import { Banner, Button, Page, PageHead, Pill } from "@/components/ui";
import { useWallet } from "@/lib/store";
import { LIMITS } from "@/lib/seed";
import { rial } from "@/lib/format";
import type { KycLevel } from "@/lib/types";

export default function Verify() {
  const { state, setKyc } = useWallet();
  return (
    <Page>
      <PageHead title="احراز هویت" sub="فقط چیزی که کم دارید پرسیده می‌شود." back="/home" />
      <Banner tone="warn">سقف‌ها نمونه‌اند و از پنل مدیریت تعیین می‌شوند.</Banner>
      <ol>
        {([1, 2, 3] as KycLevel[]).map((l) => {
          const L = LIMITS[l];
          const done = state.kyc >= l;
          return (
            <li key={l} className="border-t border-line py-4 first:border-t-0">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-bold">سطح {L.label}</h2>
                {done ? <Pill tone="good">تکمیل‌شده</Pill> : <Pill tone="warn">{L.eta}</Pill>}
              </div>
              <p className="text-sm text-muted">{L.needs}</p>
              <p className="text-sm">
                سقف روزانه‌ی تراکنش: {rial(L.tx)}؛ برداشت: {rial(L.withdraw)}
              </p>
              {state.kyc === l - 1 && (
                <Button className="mt-2" onClick={() => setKyc(l)}>
                  تکمیل این سطح
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </Page>
  );
}
