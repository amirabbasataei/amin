"use client";
import { Page, PageHead } from "@/components/ui";
import AutomationSettings from "@/features/pockets/AutomationSettings";

export default function Auto() {
  return (
    <Page>
      <PageHead title="قواعد خودکار" sub="یک بار تنظیم کنید، خودش انجام می‌شود." back="/pockets" />
      <AutomationSettings />
    </Page>
  );
}
