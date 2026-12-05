"use client";
import { faDigits } from "@amin/fa-kit";
import { useState } from "react";
import {
  Banner,
  Button,
  ButtonLink,
  Card,
  Dialog,
  JalaliDate,
  KeyValue,
  Ltr,
  PageHeader,
  SelectField,
  Spinner,
  StatusPill,
  TextAreaField,
  useToast,
} from "@/components/ui";
import { t } from "@/copy/fa";
import { problemMessage } from "@/copy/problem-messages";
import { can, useMe } from "@/features/auth/hooks";
import { QueryErrorState } from "@/features/errors/QueryErrorState";
import type { DisputeDetail, DisputeVisibility } from "@/lib/api/types";
import { newIdempotencyKey } from "@/lib/idempotency";
import { DisputeStatusPill } from "./DisputesTable";
import { useAddNote, useAssign, useAssignees, useChangeStatus, useDispute } from "./hooks";

type Event = DisputeDetail["events"][number];
type Transition = DisputeDetail["transitions"][number];

export function DisputePage({ disputeId }: { disputeId: string }) {
  const me = useMe();
  const allowed = can(me.data, "disputes.read");
  const found = useDispute(disputeId, allowed);

  if (!allowed) {
    return (
      <>
        <PageHeader title={t.disputes.title} />
        <Banner tone="warn">{t.forbidden}</Banner>
      </>
    );
  }
  if (found.isPending) return <Spinner label={t.loading} />;
  if (found.isError) {
    return <QueryErrorState error={found.error} onRetry={() => found.refetch()} />;
  }

  const { dispute, events, transitions } = found.data;
  const manage = can(me.data, "disputes.manage");
  const closed = dispute.closedAt !== null;

  return (
    <>
      <PageHeader title={t.disputes.number(dispute.caseNo)} description={dispute.subject} />
      <div className="flex flex-col gap-4">
        <Card>
          <KeyValue
            items={[
              {
                label: t.disputes.columns.status,
                value: <DisputeStatusPill status={dispute.status} />,
              },
              { label: t.disputes.columns.category, value: t.disputes.category[dispute.category] },
              {
                label: t.disputes.customer,
                value: can(me.data, "users.read") ? (
                  <ButtonLink
                    variant="ghost"
                    className="min-h-8 px-2"
                    href={`/users/${dispute.userId}`}
                  >
                    <Ltr>{faDigits(dispute.userPhoneMasked)}</Ltr>
                  </ButtonLink>
                ) : (
                  <Ltr>{faDigits(dispute.userPhoneMasked)}</Ltr>
                ),
              },
              {
                label: t.disputes.transaction,
                value: !dispute.transactionRef ? (
                  t.none
                ) : can(me.data, "tx.read") ? (
                  <ButtonLink
                    variant="ghost"
                    className="min-h-8 px-2"
                    href={`/transactions/${dispute.transactionRef}`}
                  >
                    <Ltr className="font-mono">{dispute.transactionRef}</Ltr>
                  </ButtonLink>
                ) : (
                  <Ltr className="font-mono">{dispute.transactionRef}</Ltr>
                ),
              },
              {
                label: t.disputes.columns.assignee,
                value: dispute.assignee?.fullName ?? t.disputes.unassigned,
              },
              {
                label: t.disputes.columns.created,
                value: <JalaliDate value={dispute.createdAt} />,
              },
              { label: t.disputes.updated, value: <JalaliDate value={dispute.updatedAt} /> },
              { label: t.disputes.closed, value: <JalaliDate value={dispute.closedAt} /> },
            ]}
          />
        </Card>

        <Card title={t.disputes.history}>
          <ol className="flex flex-col gap-3">
            {events.map((e) => (
              <li key={e.id} className="border-s-2 border-line ps-3">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{eventTitle(e)}</span>
                  {e.visibility === "customer" ? (
                    <StatusPill tone="info">{t.disputes.visibility.customer}</StatusPill>
                  ) : null}
                </p>
                <p className="text-xs text-muted">
                  {e.actorName ?? t.actorKind[e.actorKind]}، <JalaliDate value={e.at} />
                </p>
                {e.body ? <p className="mt-1 whitespace-pre-wrap">{e.body}</p> : null}
              </li>
            ))}
          </ol>
        </Card>

        {manage ? (
          <>
            <StatusCard
              disputeId={dispute.id}
              status={dispute.status}
              transitions={transitions}
              closed={closed}
            />
            {closed ? null : (
              // Keyed by the assignee: after a change the selector starts from the new one.
              <AssignCard
                key={dispute.assignee?.id ?? "none"}
                disputeId={dispute.id}
                current={dispute.assignee?.id ?? ""}
              />
            )}
            <NoteCard disputeId={dispute.id} />
          </>
        ) : null}
      </div>
    </>
  );
}

function eventTitle(e: Event): string {
  const ev = t.disputes.event;
  switch (e.kind) {
    case "opened":
      return ev.opened;
    case "status":
      return ev.status(e.toStatus ? t.disputes.status[e.toStatus] : t.none);
    case "assigned":
      return e.assigneeName ? ev.assigned(e.assigneeName) : ev.unassigned;
    case "note":
      return ev.note;
  }
}

function VisibilityField({
  value,
  onChange,
}: {
  value: DisputeVisibility;
  onChange: (v: DisputeVisibility) => void;
}) {
  const v = t.disputes.visibility;
  return (
    <SelectField
      label={v.label}
      hint={value === "customer" ? v.customerHint : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value as DisputeVisibility)}
    >
      <option value="internal">{v.internal}</option>
      <option value="customer">{v.customer}</option>
    </SelectField>
  );
}

function StatusCard({
  disputeId,
  status,
  transitions,
  closed,
}: {
  disputeId: string;
  status: DisputeDetail["dispute"]["status"];
  transitions: readonly Transition[];
  closed: boolean;
}) {
  const [target, setTarget] = useState<Transition | null>(null);
  return (
    <Card title={t.disputes.move.title}>
      {closed ? <p className="mb-3 text-muted">{t.disputes.move.closed}</p> : null}
      <div className="flex flex-wrap gap-2">
        {transitions.map((tr) => (
          <Button key={tr.to} variant="secondary" onClick={() => setTarget(tr)}>
            {t.disputes.move.to(t.disputes.status[tr.to])}
          </Button>
        ))}
      </div>
      <Dialog
        open={target !== null}
        onClose={() => setTarget(null)}
        title={target ? t.disputes.move.to(t.disputes.status[target.to]) : ""}
      >
        {target ? (
          <StatusForm
            disputeId={disputeId}
            from={status}
            transition={target}
            onClose={() => setTarget(null)}
          />
        ) : null}
      </Dialog>
    </Card>
  );
}

function StatusForm({
  disputeId,
  from,
  transition,
  onClose,
}: {
  disputeId: string;
  from: DisputeDetail["dispute"]["status"];
  transition: Transition;
  onClose: () => void;
}) {
  const m = t.disputes.move;
  const change = useChangeStatus(disputeId);
  const { notify } = useToast();
  // What the member saw when they chose: if the case has moved since, the server refuses.
  const [seen] = useState(from);
  const [key] = useState(newIdempotencyKey);
  const [note, setNote] = useState("");
  const [visibility, setVisibility] = useState<DisputeVisibility>("internal");
  const valid = !transition.noteRequired || note.trim().length > 0;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        change.mutate(
          {
            key,
            body: {
              from: seen,
              to: transition.to,
              visibility,
              ...(note.trim() ? { note: note.trim() } : {}),
            },
          },
          {
            onSuccess: () => {
              notify(m.done, "good");
              onClose();
            },
          },
        );
      }}
    >
      {change.isError ? <Banner tone="bad">{problemMessage(change.error)}</Banner> : null}
      <TextAreaField
        label={m.note}
        hint={transition.noteRequired ? m.noteRequired : undefined}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={3}
        maxLength={2000}
      />
      <VisibilityField value={visibility} onChange={setVisibility} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          {t.cancel}
        </Button>
        <Button type="submit" loading={change.isPending} disabled={!valid}>
          {m.submit}
        </Button>
      </div>
    </form>
  );
}

function AssignCard({ disputeId, current }: { disputeId: string; current: string }) {
  const a = t.disputes.assign;
  const assignees = useAssignees(true);
  const assign = useAssign(disputeId);
  const { notify } = useToast();
  const [chosen, setChosen] = useState(current);
  const [key, setKey] = useState(newIdempotencyKey);
  return (
    <Card title={a.title}>
      <form
        className="flex max-w-md flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          assign.mutate(
            { assigneeId: chosen || null, key },
            {
              onSuccess: () => {
                setKey(newIdempotencyKey());
                notify(a.done, "good");
              },
            },
          );
        }}
      >
        {assign.isError ? <Banner tone="bad">{problemMessage(assign.error)}</Banner> : null}
        <SelectField label={a.select} value={chosen} onChange={(e) => setChosen(e.target.value)}>
          <option value="">{t.disputes.unassigned}</option>
          {(assignees.data?.assignees ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.fullName}
            </option>
          ))}
        </SelectField>
        <div>
          <Button type="submit" loading={assign.isPending} disabled={chosen === current}>
            {a.submit}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function NoteCard({ disputeId }: { disputeId: string }) {
  const n = t.disputes.note;
  const add = useAddNote(disputeId);
  const { notify } = useToast();
  const [body, setBody] = useState("");
  const [visibility, setVisibility] = useState<DisputeVisibility>("internal");
  const [key, setKey] = useState(newIdempotencyKey);
  return (
    <Card title={n.title}>
      <form
        className="flex max-w-xl flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!body.trim()) return;
          add.mutate(
            { body: body.trim(), visibility, key },
            {
              onSuccess: () => {
                setBody("");
                setVisibility("internal");
                setKey(newIdempotencyKey());
                notify(n.done, "good");
              },
            },
          );
        }}
      >
        {add.isError ? <Banner tone="bad">{problemMessage(add.error)}</Banner> : null}
        <TextAreaField
          label={n.body}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          maxLength={2000}
        />
        <VisibilityField value={visibility} onChange={setVisibility} />
        <div>
          <Button type="submit" loading={add.isPending} disabled={!body.trim()}>
            {n.submit}
          </Button>
        </div>
      </form>
    </Card>
  );
}
