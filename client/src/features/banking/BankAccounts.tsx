"use client";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Banner, Button, Field, LinkButton, ListRow, TextInput } from "@/components/ui";
import { StepUpCancelled, useStepUp } from "@/features/auth/use-step-up";
import { Loaded } from "@/features/errors/QueryState";
import { problemText } from "@/features/errors/problem-text";
import type { BankAccount } from "@/lib/api/types";
import { toLatinDigits } from "@/lib/format";
import { useIntentKey } from "@/lib/use-intent-key";
import { addBankAccount, removeBankAccount, useBankAccounts, useRefreshBankAccounts } from "./api";

function Row({
  account,
  busy,
  onRemove,
}: {
  account: BankAccount;
  busy: boolean;
  onRemove: () => void;
}) {
  return (
    <ListRow className="flex items-center justify-between gap-3">
      <span className="min-w-0">
        <b className="block">{account.bankName}</b>
        <span className="block truncate text-[13px] text-muted">
          <bdi dir="ltr">{account.iban}</bdi>
        </span>
        <span className="block text-[13px] text-muted">به نام {account.ownerName}</span>
      </span>
      <Button variant="ghost" disabled={busy} onClick={onRemove}>
        حذف
      </Button>
    </ListRow>
  );
}

export function BankAccounts({ verified }: { verified: boolean }) {
  const accounts = useBankAccounts();
  const refresh = useRefreshBankAccounts();
  const stepUp = useStepUp();
  const [iban, setIban] = useState("");
  const addIntent = useIntentKey();
  const removeIntent = useIntentKey();
  const add = useMutation({
    mutationFn: (value: string) => addBankAccount(value, addIntent.keyFor({ iban: value })),
    onSuccess: async () => {
      addIntent.done();
      setIban("");
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      stepUp.run(() => removeBankAccount(id, removeIntent.keyFor({ id }))),
    onSuccess: async () => {
      removeIntent.done();
      await refresh();
    },
  });
  const value = toLatinDigits(iban).replace(/\s/g, "").toUpperCase();

  return (
    <>
      {remove.isError && !(remove.error instanceof StepUpCancelled) && (
        <div role="alert">
          <Banner tone="bad">{problemText(remove.error)}</Banner>
        </div>
      )}
      <Loaded queries={{ accounts }}>
        {(data) =>
          data.accounts.length ? (
            data.accounts.map((a) => (
              <Row
                key={a.id}
                account={a}
                busy={remove.isPending}
                onRemove={() => remove.mutate(a.id)}
              />
            ))
          ) : (
            <p className="text-sm text-muted">هنوز حساب بانکی اضافه نکرده‌اید.</p>
          )
        }
      </Loaded>
      {!verified && (
        <div className="mt-3">
          <Banner
            tone="warn"
            action={
              <LinkButton variant="ghost" href="/verify">
                احراز هویت
              </LinkButton>
            }
          >
            برای افزودن حساب بانکی، اول هویتتان را تأیید کنید.
          </Banner>
        </div>
      )}
      <form
        className="mt-4 border-t border-line pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (value && !add.isPending) add.mutate(value);
        }}
      >
        {add.isError && (
          <div role="alert">
            <Banner tone="bad">{problemText(add.error)}</Banner>
          </div>
        )}
        <Field label="شماره‌ی شبا" hint="حساب باید به نام خودتان باشد.">
          <TextInput
            dir="ltr"
            placeholder="IR"
            autoComplete="off"
            maxLength={34}
            value={iban}
            onChange={(e) => setIban(e.target.value)}
          />
        </Field>
        <Button type="submit" variant="ghost" disabled={!value || add.isPending}>
          افزودن حساب
        </Button>
      </form>
      {stepUp.dialog}
    </>
  );
}
