"use client";
import { faDigits } from "@amin/fa-kit";
import { useState } from "react";
import {
  Banner,
  Button,
  Card,
  DataTable,
  JalaliDate,
  JsonBlock,
  Ltr,
  ReasonDialog,
  StatusPill,
  useToast,
  type Column,
} from "@/components/ui";
import { t } from "@/copy/fa";
import { problemMessage } from "@/copy/problem-messages";
import { can, useMe } from "@/features/auth/hooks";
import type { UserDetail, UserSession } from "@/lib/api/types";
import { newIdempotencyKey } from "@/lib/idempotency";
import { useRevokeSessions } from "./hooks";

type Passkey = UserDetail["passkeys"][number];
/** Which sessions the open dialog is about: one, all of them, or none (closed). */
type Target = { sessionId: string | null; key: string } | null;

export function SessionsTab({ user }: { user: UserDetail }) {
  const s = t.userView.sessions;
  const me = useMe();
  const mayRevoke = can(me.data, "users.sessions.revoke");
  const revoke = useRevokeSessions(user.profile.id);
  const { notify } = useToast();
  const [target, setTarget] = useState<Target>(null);

  const ask = (sessionId: string | null) => setTarget({ sessionId, key: newIdempotencyKey() });
  const close = () => {
    revoke.reset();
    setTarget(null);
  };
  const confirm = (reason: string) => {
    if (!target) return;
    revoke.mutate(
      { sessionId: target.sessionId, key: target.key, reason },
      {
        onSuccess: (res) => {
          notify(s.revoked(res.revoked), "good");
          close();
        },
      },
    );
  };

  const columns: Column<UserSession>[] = [
    { id: "started", header: s.started, cell: (x) => <JalaliDate value={x.createdAt} /> },
    { id: "agent", header: s.agent, cell: (x) => <Ltr>{x.userAgent ?? t.none}</Ltr> },
    { id: "address", header: s.address, cell: (x) => <Ltr>{x.ipHint ?? t.none}</Ltr> },
    ...(mayRevoke
      ? [
          {
            id: "actions",
            header: s.actions,
            cell: (x: UserSession) => (
              <Button variant="ghost" className="min-h-8 px-2" onClick={() => ask(x.id)}>
                {s.revokeOne}
              </Button>
            ),
          },
        ]
      : []),
  ];

  const passkeyColumns: Column<Passkey>[] = [
    { id: "name", header: s.passkeyName, cell: (p) => <Ltr>{p.name}</Ltr> },
    { id: "created", header: s.passkeyCreated, cell: (p) => <JalaliDate value={p.createdAt} /> },
    { id: "used", header: s.passkeyUsed, cell: (p) => <JalaliDate value={p.lastUsedAt} /> },
    {
      id: "state",
      header: s.passkeyState,
      cell: (p) => (
        <StatusPill tone={p.revokedAt ? "neutral" : "good"}>
          {p.revokedAt ? s.passkeyRevoked : t.userView.banks.live}
        </StatusPill>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <Card title={s.title}>
        <div className="flex flex-col gap-3">
          {mayRevoke && user.sessions.length > 0 ? (
            <div>
              <Button variant="danger" onClick={() => ask(null)}>
                {s.revokeAll}
              </Button>
            </div>
          ) : null}
          <DataTable
            caption={s.title}
            columns={columns}
            rows={user.sessions}
            rowKey={(x) => x.id}
            empty={s.empty}
          />
        </div>
      </Card>
      <Card title={s.passkeys}>
        <DataTable
          caption={s.passkeys}
          columns={passkeyColumns}
          rows={user.passkeys}
          rowKey={(p) => p.id}
          empty={s.noPasskeys}
        />
      </Card>
      <ReasonDialog
        open={target !== null}
        title={target?.sessionId ? s.revokeOneTitle : s.revokeAllTitle}
        intro={s.revokeIntro}
        confirmLabel={target?.sessionId ? s.revokeOne : s.revokeAll}
        danger
        pending={revoke.isPending}
        error={revoke.isError ? problemMessage(revoke.error) : null}
        onConfirm={confirm}
        onClose={close}
      />
    </div>
  );
}

type Activity = NonNullable<UserDetail["activity"]>[number];

/** A reveal in words (which field, why); anything else as the redacted data the log holds. */
function Details({ entry }: { entry: Activity }) {
  const a = t.userView.activity;
  const details = (entry.details ?? {}) as { field?: unknown; reason?: unknown };
  if (entry.action === "pii.reveal" || entry.action === "user.sessions_revoked") {
    const field = typeof details.field === "string" ? t.piiFields[details.field] : null;
    return (
      <span>
        {field ? <span className="font-semibold">{field}. </span> : null}
        {a.reason}: {String(details.reason ?? t.none)}
      </span>
    );
  }
  return <JsonBlock value={entry.details} label={a.details} />;
}

export function ActivityTab({ user }: { user: UserDetail }) {
  const a = t.userView.activity;
  if (user.activity === null) return <Banner tone="warn">{a.forbidden}</Banner>;
  const columns: Column<Activity>[] = [
    { id: "at", header: a.at, cell: (x) => <JalaliDate value={x.at} /> },
    {
      id: "actor",
      header: a.actor,
      cell: (x) => x.actorName ?? t.actorKind[x.actorKind] ?? x.actorKind,
    },
    {
      id: "action",
      header: a.action,
      cell: (x) => t.auditActions[x.action] ?? <Ltr>{x.action}</Ltr>,
    },
    { id: "details", header: a.details, cell: (x) => <Details entry={x} /> },
    { id: "ip", header: a.ip, cell: (x) => <Ltr>{x.ip ? faDigits(x.ip) : t.none}</Ltr> },
  ];
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted">{a.intro}</p>
      <DataTable
        caption={t.userView.tabs.activity}
        columns={columns}
        rows={user.activity}
        rowKey={(x) => x.seq}
        empty={a.empty}
      />
    </div>
  );
}
