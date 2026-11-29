"use client";
import { useState } from "react";
import { Button, Field, Page, PageHead, Pill, Section, Rows, inputCls } from "@/components/ui";
import { useWallet } from "@/lib/store";
import { LIMITS } from "@/lib/seed";
import { createPasskey, passkeyError } from "@/lib/passkey";

const products = [
  { n: "امیان", r: "سرمایه‌گذار", k: "amianDown" },
  { n: "کریمان", r: "نیکوکار", k: "qatrehDown" },
] as const;

function PasskeyRow() {
  const { state, setPasskey } = useWallet();
  const [err, setErr] = useState("");
  return (
    <div className="mb-2">
      <div className="flex items-center justify-between gap-3 py-2">
        <span>ورود با اثرانگشت یا چهره</span>
        {state.passkeyId ? (
          <span className="flex items-center gap-2">
            <Pill tone="good">فعال</Pill>
            <Button variant="ghost" onClick={() => setPasskey(null)}>
              حذف
            </Button>
          </span>
        ) : (
          <Button
            variant="ghost"
            onClick={async () => {
              setErr("");
              try {
                setPasskey(await createPasskey(state.userId, state.userName));
              } catch (e) {
                setErr(passkeyError(e));
              }
            }}
          >
            فعال‌سازی
          </Button>
        )}
      </div>
      {err && <p className="text-sm text-bad">{err}</p>}
    </div>
  );
}

export default function Settings() {
  const { state, verifyBank, addBank, signOut } = useWallet();
  const [bank, setBank] = useState("");
  const [iban, setIban] = useState("");
  const [tfa, setTfa] = useState(true);
  return (
    <Page>
      <PageHead title="تنظیمات" back="/home" />
      <Section title="هویت یکپارچه">
        <Rows
          rows={[
            { k: "نام", v: state.userName },
            { k: "شناسه‌ی امین", v: <span dir="ltr">{state.userId}</span> },
            { k: "سطح احراز", v: LIMITS[state.kyc].label },
          ]}
        />
      </Section>
      <Section title="محصولات متصل">
        {products.map((p) => (
          <div
            key={p.n}
            className="flex items-center justify-between border-t border-line py-2.5 first:border-t-0"
          >
            <span>
              <b>{p.n}</b>
              <span className="ms-2 text-sm text-muted">نقش: {p.r}</span>
            </span>
            {state.scenario[p.k] ? (
              <Pill tone="warn">موقتاً در دسترس نیست</Pill>
            ) : (
              <Pill tone="good">متصل</Pill>
            )}
          </div>
        ))}
      </Section>
      <Section title="حساب‌های بانکی">
        {state.banks.map((b) => (
          <div
            key={b.id}
            className="flex items-center justify-between gap-3 border-t border-line py-2.5 first:border-t-0"
          >
            <span className="min-w-0">
              <b className="block">{b.bank}</b>
              <span className="block truncate text-[13px] text-muted" dir="ltr">
                {b.iban}
              </span>
            </span>
            {b.verified ? (
              <Pill tone="good">تأییدشده</Pill>
            ) : (
              <Button variant="ghost" onClick={() => verifyBank(b.id)}>
                تأیید حساب
              </Button>
            )}
          </div>
        ))}
        <form
          className="mt-4 border-t border-line pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (bank && iban) {
              addBank(bank, iban);
              setBank("");
              setIban("");
            }
          }}
        >
          <Field label="نام بانک">
            <input className={inputCls} value={bank} onChange={(e) => setBank(e.target.value)} />
          </Field>
          <Field label="شماره‌ی شبا" hint="حساب باید به نام خودتان باشد.">
            <input
              className={inputCls}
              dir="ltr"
              placeholder="IR"
              value={iban}
              onChange={(e) => setIban(e.target.value)}
            />
          </Field>
          <Button type="submit" variant="ghost" disabled={!bank || !iban}>
            افزودن حساب
          </Button>
        </form>
      </Section>
      <Section title="امنیت">
        <PasskeyRow />
        <label className="flex items-center justify-between py-2">
          <span>ورود دومرحله‌ای</span>
          <input
            type="checkbox"
            className="size-5 accent-[var(--color-lapis)]"
            checked={tfa}
            onChange={(e) => setTfa(e.target.checked)}
          />
        </label>
      </Section>
      <Button variant="ghost" onClick={signOut}>
        خروج از حساب
      </Button>
    </Page>
  );
}
