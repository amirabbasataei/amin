"use client";
import { useState, type FormEvent } from "react";
import {
  Banner,
  Button,
  Card,
  JalaliDate,
  KeyValue,
  Ltr,
  PageHeader,
  TextField,
  useToast,
} from "@/components/ui";
import { roleName, t } from "@/copy/fa";
import { problemMessage } from "@/copy/problem-messages";
import { useMe } from "@/features/auth/hooks";
import { RecoveryCodes } from "@/features/auth/RecoveryCodes";
import { useWithReauth } from "@/features/auth/Reauth";
import { QueryErrorState } from "@/features/errors/QueryErrorState";
import { useChangePassword, useRegenerateRecoveryCodes } from "./hooks";

/** حساب من: who I am, my session, a new password, new recovery codes. */
export function MePage() {
  const me = useMe();
  if (!me.data) return <QueryErrorState error={me.error} onRetry={() => me.refetch()} />;
  const staff = me.data;
  return (
    <>
      <PageHeader title={t.me.title} />
      {staff.mustChangePassword ? (
        <Banner tone="warn" className="mb-4">
          {t.me.forcedPassword}
        </Banner>
      ) : null}
      <div className="grid max-w-4xl gap-4 lg:grid-cols-2">
        <Card title={t.me.profile}>
          <KeyValue
            items={[
              { label: t.me.name, value: staff.fullName },
              { label: t.me.login, value: <Ltr>{staff.login}</Ltr> },
              { label: t.me.role, value: roleName(staff.roleId) },
            ]}
          />
        </Card>
        <Card title={t.me.session}>
          <KeyValue
            items={[
              { label: t.me.sessionStarted, value: <JalaliDate value={staff.session.startedAt} /> },
              {
                label: t.me.sessionEnds,
                value: <JalaliDate value={staff.session.absoluteExpiresAt} />,
              },
              {
                label: t.me.sessionIdle,
                value: t.me.idleMinutes(Math.round(staff.session.idleTimeoutSeconds / 60)),
              },
            ]}
          />
        </Card>
        <PasswordCard />
        {staff.mustChangePassword ? null : <RecoveryCard />}
      </div>
    </>
  );
}

function PasswordCard() {
  const change = useChangePassword();
  const { notify } = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const mismatch = repeat.length > 0 && next !== repeat;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (next !== repeat) return;
    change.mutate(
      { currentPassword: current, newPassword: next },
      {
        onSuccess: () => {
          setCurrent("");
          setNext("");
          setRepeat("");
          notify(t.me.passwordChanged, "good");
        },
      },
    );
  };

  return (
    <Card title={t.me.password}>
      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        {change.isError ? <Banner tone="bad">{problemMessage(change.error)}</Banner> : null}
        <TextField
          label={t.me.currentPassword}
          type="password"
          autoComplete="current-password"
          dir="ltr"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          required
        />
        <TextField
          label={t.me.newPassword}
          type="password"
          autoComplete="new-password"
          dir="ltr"
          hint={t.me.passwordHint}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          required
        />
        <TextField
          label={t.me.repeatPassword}
          type="password"
          autoComplete="new-password"
          dir="ltr"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          error={mismatch ? t.me.passwordMismatch : undefined}
          required
        />
        <Button
          type="submit"
          loading={change.isPending}
          disabled={!current || !next || next !== repeat}
        >
          {t.me.changePassword}
        </Button>
      </form>
    </Card>
  );
}

function RecoveryCard() {
  const regenerate = useRegenerateRecoveryCodes();
  const withReauth = useWithReauth();
  return (
    <Card title={t.me.recovery}>
      <div className="flex flex-col gap-3">
        <p className="text-muted">{t.me.recoveryIntro}</p>
        {regenerate.isError ? <Banner tone="bad">{problemMessage(regenerate.error)}</Banner> : null}
        {regenerate.data ? (
          <>
            <h3 className="font-bold">{t.me.newCodes}</h3>
            <Banner tone="warn">{t.enroll.codesWarning}</Banner>
            <RecoveryCodes codes={regenerate.data.recoveryCodes} />
          </>
        ) : null}
        <div>
          <Button
            variant="secondary"
            loading={regenerate.isPending}
            onClick={() => withReauth(() => regenerate.mutateAsync()).catch(() => undefined)}
          >
            {t.me.regenerate}
          </Button>
        </div>
      </div>
    </Card>
  );
}
