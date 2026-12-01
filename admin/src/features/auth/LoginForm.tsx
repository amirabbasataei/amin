"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Banner, Button, TextField } from "@/components/ui";
import { t } from "@/copy/fa";
import { problemMessage } from "@/copy/problem-messages";
import { useLogin, useMe } from "./hooks";

/** Step 1 of sign-in: login and password. The password is held in state only while typing. */
export function LoginForm({ ended }: { ended: boolean }) {
  const router = useRouter();
  const login = useLogin();
  const me = useMe();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);

  // Someone who already has a verified session does not need to sign in again.
  useEffect(() => {
    if (me.data) router.replace(me.data.mustChangePassword ? "/me" : "/");
  }, [me.data, router]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate(
      { login: name.trim(), password },
      {
        onSuccess: (res) => {
          setPassword("");
          router.push(res.next === "enroll" ? "/enroll" : "/login/totp");
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <h1 className="text-xl font-extrabold text-ink">{t.login.title}</h1>
      <p className="text-muted">{t.login.intro}</p>
      {ended && !login.isError ? <Banner tone="warn">{t.login.sessionEnded}</Banner> : null}
      {login.isError ? <Banner tone="bad">{problemMessage(login.error)}</Banner> : null}
      <TextField
        label={t.login.login}
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="username"
        dir="ltr"
        required
        ref={first}
      />
      <TextField
        label={t.login.password}
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="current-password"
        dir="ltr"
        required
      />
      <Button type="submit" loading={login.isPending} disabled={!name.trim() || !password}>
        {login.isPending ? t.login.submitting : t.login.submit}
      </Button>
    </form>
  );
}
