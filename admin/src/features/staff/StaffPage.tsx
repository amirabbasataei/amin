"use client";
import { useState } from "react";
import {
  Banner,
  Button,
  DataTable,
  Dialog,
  JalaliDate,
  Ltr,
  PageHeader,
  SelectField,
  StatusPill,
  TextField,
  useToast,
  type Column,
} from "@/components/ui";
import { roleName, t } from "@/copy/fa";
import { problemMessage } from "@/copy/problem-messages";
import { can, useMe } from "@/features/auth/hooks";
import { useWithReauth } from "@/features/auth/Reauth";
import { QueryErrorState } from "@/features/errors/QueryErrorState";
import type { RoleId, StaffMember } from "@/lib/api/types";
import { newIdempotencyKey } from "@/lib/idempotency";
import { useChangeRole, useCreateStaff, useRoles, useSetStaffStatus, useStaffList } from "./hooks";
import { generatePassword } from "./password";

/** کارکنان و نقش‌ها. Shown only with `staff.manage`; the server enforces it on every call. */
export function StaffPage() {
  const me = useMe();
  const allowed = can(me.data, "staff.manage");
  const list = useStaffList(allowed);
  const roles = useRoles(allowed);
  const [creating, setCreating] = useState(false);
  const [roleOf, setRoleOf] = useState<StaffMember | null>(null);
  const [toggleOf, setToggleOf] = useState<StaffMember | null>(null);

  if (!allowed) {
    return (
      <>
        <PageHeader title={t.staff.title} />
        <Banner tone="warn">{t.staff.forbidden}</Banner>
      </>
    );
  }

  const columns: Column<StaffMember>[] = [
    { id: "name", header: t.staff.columns.name, cell: (s) => s.fullName },
    { id: "login", header: t.staff.columns.login, cell: (s) => <Ltr>{s.login}</Ltr> },
    { id: "role", header: t.staff.columns.role, cell: (s) => roleName(s.roleId) },
    {
      id: "status",
      header: t.staff.columns.status,
      cell: (s) => (
        <span className="flex flex-wrap gap-1">
          <StatusPill tone={s.status === "active" ? "good" : "neutral"}>
            {t.staff.status[s.status]}
          </StatusPill>
          {s.mustChangePassword ? <StatusPill tone="warn">{t.staff.mustChange}</StatusPill> : null}
        </span>
      ),
    },
    {
      id: "totp",
      header: t.staff.columns.totp,
      cell: (s) => (
        <StatusPill tone={s.totpEnrolled ? "good" : "warn"}>
          {s.totpEnrolled ? t.staff.totp.enrolled : t.staff.totp.pending}
        </StatusPill>
      ),
    },
    {
      id: "created",
      header: t.staff.columns.created,
      cell: (s) => <JalaliDate value={s.createdAt} style="date" />,
    },
    {
      id: "actions",
      header: t.staff.columns.actions,
      cell: (s) =>
        s.id === me.data?.id ? null : (
          <span className="flex flex-wrap gap-1">
            <Button variant="ghost" className="min-h-8 px-2" onClick={() => setRoleOf(s)}>
              {t.staff.role.action}
            </Button>
            <Button variant="ghost" className="min-h-8 px-2" onClick={() => setToggleOf(s)}>
              {s.status === "active" ? t.staff.toggle.disable : t.staff.toggle.enable}
            </Button>
          </span>
        ),
    },
  ];

  const state = list.isPending ? "loading" : list.isError ? "error" : "ready";

  return (
    <>
      <PageHeader
        title={t.staff.title}
        description={t.staff.intro}
        actions={<Button onClick={() => setCreating(true)}>{t.staff.add}</Button>}
      />
      <DataTable
        caption={t.staff.title}
        columns={columns}
        rows={list.data?.staff ?? []}
        rowKey={(s) => s.id}
        state={state}
        empty={t.staff.empty}
        error={<QueryErrorState error={list.error} onRetry={() => list.refetch()} />}
      />
      <CreateStaffDialog
        open={creating}
        onClose={() => setCreating(false)}
        roles={roles.data?.roles ?? []}
      />
      <ChangeRoleDialog
        target={roleOf}
        onClose={() => setRoleOf(null)}
        roles={roles.data?.roles ?? []}
      />
      <ToggleStatusDialog target={toggleOf} onClose={() => setToggleOf(null)} />
    </>
  );
}

type RoleOption = { id: string; nameFa: string };

function RoleOptions({ roles }: { roles: readonly RoleOption[] }) {
  return (
    <>
      {roles.map((r) => (
        <option key={r.id} value={r.id}>
          {r.nameFa}
        </option>
      ))}
    </>
  );
}

function CreateStaffDialog({
  open,
  onClose,
  roles,
}: {
  open: boolean;
  onClose: () => void;
  roles: readonly RoleOption[];
}) {
  const create = useCreateStaff();
  const { notify } = useToast();
  const [fullName, setFullName] = useState("");
  const [login, setLogin] = useState("");
  const [roleId, setRoleId] = useState("");
  const [password, setPassword] = useState("");

  const close = () => {
    create.reset();
    setFullName("");
    setLogin("");
    setRoleId("");
    setPassword("");
    onClose();
  };

  const valid = fullName.trim() && login.trim().length >= 3 && roleId && password;
  const submit = () =>
    create.mutate(
      {
        fullName: fullName.trim(),
        login: login.trim(),
        roleId: roleId as RoleId,
        initialPassword: password,
      },
      {
        onSuccess: () => {
          notify(t.staff.create.done, "good");
          close();
        },
      },
    );

  return (
    <Dialog
      open={open}
      onClose={close}
      title={t.staff.create.title}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {t.cancel}
          </Button>
          <Button loading={create.isPending} disabled={!valid} onClick={submit}>
            {t.staff.create.submit}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) submit();
        }}
      >
        {create.isError ? <Banner tone="bad">{problemMessage(create.error)}</Banner> : null}
        <TextField
          label={t.staff.create.name}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          required
        />
        <TextField
          label={t.staff.create.login}
          value={login}
          onChange={(e) => setLogin(e.target.value)}
          dir="ltr"
          autoComplete="off"
          required
        />
        <SelectField
          label={t.staff.create.role}
          value={roleId}
          onChange={(e) => setRoleId(e.target.value)}
          required
        >
          <option value="" disabled>
            —
          </option>
          <RoleOptions roles={roles} />
        </SelectField>
        <TextField
          label={t.staff.create.password}
          hint={t.staff.create.passwordHint}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          dir="ltr"
          autoComplete="off"
          required
        />
        <div>
          <Button variant="ghost" onClick={() => setPassword(generatePassword())}>
            {t.staff.create.generate}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ChangeRoleDialog({
  target,
  onClose,
  roles,
}: {
  target: StaffMember | null;
  onClose: () => void;
  roles: readonly RoleOption[];
}) {
  const change = useChangeRole();
  const withReauth = useWithReauth();
  const { notify } = useToast();
  const [roleId, setRoleId] = useState("");
  // One key per intent: kept while the same change is retried (also after a re-auth), new for the next one.
  const [key, setKey] = useState(newIdempotencyKey);

  const close = () => {
    change.reset();
    setRoleId("");
    setKey(newIdempotencyKey());
    onClose();
  };

  const submit = async () => {
    if (!target || !roleId) return;
    try {
      await withReauth(() => change.mutateAsync({ id: target.id, roleId: roleId as RoleId, key }));
      notify(t.staff.role.done, "good");
      close();
    } catch {
      // the error is shown in the dialog from `change.error`
    }
  };

  return (
    <Dialog
      open={target !== null}
      onClose={close}
      title={target ? t.staff.role.title(target.fullName) : ""}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {t.cancel}
          </Button>
          <Button
            loading={change.isPending}
            disabled={!roleId || roleId === target?.roleId}
            onClick={submit}
          >
            {t.staff.role.submit}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-muted">{t.staff.role.intro}</p>
        {change.isError ? <Banner tone="bad">{problemMessage(change.error)}</Banner> : null}
        <SelectField
          label={t.staff.role.select}
          value={roleId || target?.roleId || ""}
          onChange={(e) => setRoleId(e.target.value)}
        >
          <RoleOptions roles={roles} />
        </SelectField>
      </div>
    </Dialog>
  );
}

function ToggleStatusDialog({
  target,
  onClose,
}: {
  target: StaffMember | null;
  onClose: () => void;
}) {
  const set = useSetStaffStatus();
  const { notify } = useToast();
  const [key, setKey] = useState(newIdempotencyKey);
  const disabling = target?.status === "active";

  const close = () => {
    set.reset();
    setKey(newIdempotencyKey());
    onClose();
  };

  const submit = () => {
    if (!target) return;
    set.mutate(
      { id: target.id, status: disabling ? "disabled" : "active", key },
      {
        onSuccess: () => {
          notify(disabling ? t.staff.toggle.disabled : t.staff.toggle.enabled, "good");
          close();
        },
      },
    );
  };

  return (
    <Dialog
      open={target !== null}
      onClose={close}
      title={
        target
          ? disabling
            ? t.staff.toggle.disableTitle(target.fullName)
            : t.staff.toggle.enable
          : ""
      }
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {t.cancel}
          </Button>
          <Button
            variant={disabling ? "danger" : "primary"}
            loading={set.isPending}
            onClick={submit}
          >
            {disabling ? t.staff.toggle.disable : t.staff.toggle.enable}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {disabling ? <p className="text-muted">{t.staff.toggle.disableIntro}</p> : null}
        {set.isError ? <Banner tone="bad">{problemMessage(set.error)}</Banner> : null}
      </div>
    </Dialog>
  );
}
