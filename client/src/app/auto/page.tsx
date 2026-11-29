"use client";
import AutoSettings from "@/components/AutoSettings";
import { Page, PageHead } from "@/components/ui";

export default function Auto() {
  return (
    <Page>
      <PageHead title="قواعد خودکار" sub="یک بار تنظیم کنید، خودش انجام می‌شود." back="/pockets" />
      <AutoSettings />
    </Page>
  );
}
