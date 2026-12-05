"use client";
import { Button, KeyValueList, Page, PageHead, Section } from "@/components/ui";
import { Passkeys } from "@/features/auth/Passkeys";
import { BankAccounts } from "@/features/banking/BankAccounts";
import { kycLabel } from "@/features/kyc/levels";
import { useSession } from "@/features/shell/session";
import { faDigits } from "@/lib/format";

export default function Settings() {
  const { me, signOut, signingOut } = useSession();
  return (
    <Page>
      <PageHead title="تنظیمات" back="/home" />
      <Section title="هویت">
        <KeyValueList
          rows={[
            { k: "نام", v: me.fullName ?? "هنوز تأیید نشده" },
            { k: "موبایل", v: <bdi dir="ltr">{faDigits(me.phone.replace(/^\+98/, "0"))}</bdi> },
            { k: "سطح احراز", v: kycLabel(me.kycLevel) },
          ]}
        />
      </Section>
      <Section title="حساب‌های بانکی">
        <BankAccounts verified={me.kycLevel > 0} />
      </Section>
      <Section title="ورود با اثرانگشت یا چهره">
        <Passkeys />
      </Section>
      <Button variant="ghost" disabled={signingOut} onClick={signOut}>
        خروج از حساب
      </Button>
    </Page>
  );
}
