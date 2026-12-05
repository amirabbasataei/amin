"use client";
import { faDigits } from "@amin/fa-kit";
import {
  Card,
  DataTable,
  JalaliDate,
  KeyValue,
  Ltr,
  MaskedValue,
  Money,
  StatusPill,
  type Column,
} from "@/components/ui";
import { t } from "@/copy/fa";
import { problemMessage } from "@/copy/problem-messages";
import { can, useMe } from "@/features/auth/hooks";
import type { RevealField, UserDetail } from "@/lib/api/types";
import { assetOf, UserStatusPill } from "./display";
import { useReveal } from "./hooks";

/** A masked field of the customer, revealable only for a member who holds the permission. */
function Personal({
  userId,
  field,
  masked,
  label,
  ltr = true,
  bankAccountId,
}: {
  userId: string;
  field: RevealField;
  masked: string;
  label: string;
  ltr?: boolean;
  bankAccountId?: string;
}) {
  const me = useMe();
  const reveal = useReveal(userId);
  return (
    <MaskedValue
      masked={faDigits(masked)}
      label={label}
      ltr={ltr}
      errorMessage={problemMessage}
      onReveal={
        can(me.data, "users.pii.reveal")
          ? async (reason) => faDigits(await reveal(field, reason, bankAccountId))
          : undefined
      }
    />
  );
}

export function ProfileTab({ user }: { user: UserDetail }) {
  const f = t.userView.fields;
  const p = user.profile;
  return (
    <Card>
      <KeyValue
        items={[
          { label: f.id, value: <Ltr className="font-mono">{p.id}</Ltr> },
          {
            label: f.phone,
            value: <Personal userId={p.id} field="phone" masked={p.phoneMasked} label={f.phone} />,
          },
          {
            label: f.name,
            value: p.nameMasked ? (
              <Personal
                userId={p.id}
                field="fullName"
                masked={p.nameMasked}
                label={f.name}
                ltr={false}
              />
            ) : (
              t.userView.noName
            ),
          },
          { label: f.status, value: <UserStatusPill status={p.status} /> },
          { label: f.level, value: t.level(p.kycLevel) },
          { label: f.created, value: <JalaliDate value={p.createdAt} /> },
          {
            label: f.amian,
            value: p.legacyAmianLinked ? t.userView.amianLinked : t.userView.amianNotLinked,
          },
        ]}
      />
    </Card>
  );
}

type KycCase = UserDetail["identity"]["cases"][number];

const caseTone = {
  pending: "warn",
  approved: "good",
  rejected: "bad",
  expired: "neutral",
} as const;

export function IdentityTab({ user }: { user: UserDetail }) {
  const f = t.userView.fields;
  const l = t.userView.limits;
  const c = t.userView.cases;
  const { limits, nationalIdMasked, verifiedAt, cases } = user.identity;
  const rial = assetOf(user, "rial");
  const amount = (minor: string) => (
    <Money minor={minor} decimals={rial.decimals} unit={rial.unit} />
  );

  const columns: Column<KycCase>[] = [
    { id: "level", header: c.level, cell: (k) => t.level(k.level) },
    { id: "provider", header: c.provider, cell: (k) => <Ltr>{k.provider}</Ltr> },
    {
      id: "status",
      header: c.status,
      cell: (k) => (
        <StatusPill tone={caseTone[k.status]}>{t.userView.caseStatus[k.status]}</StatusPill>
      ),
    },
    {
      id: "reason",
      header: c.reason,
      cell: (k) => (k.reasonCode ? <Ltr>{k.reasonCode}</Ltr> : t.none),
    },
    { id: "created", header: c.created, cell: (k) => <JalaliDate value={k.createdAt} /> },
    { id: "decided", header: c.decided, cell: (k) => <JalaliDate value={k.decidedAt} /> },
  ];

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <KeyValue
          items={[
            { label: f.level, value: t.level(user.profile.kycLevel) },
            {
              label: f.nationalId,
              value: nationalIdMasked ? (
                <Personal
                  userId={user.profile.id}
                  field="nationalId"
                  masked={nationalIdMasked}
                  label={f.nationalId}
                />
              ) : (
                t.userView.notVerified
              ),
            },
            { label: f.verifiedAt, value: <JalaliDate value={verifiedAt} /> },
          ]}
        />
      </Card>
      <Card title={l.title}>
        <KeyValue
          items={[
            { label: l.perTx, value: limits.perTxMinor ? amount(limits.perTxMinor) : l.noPerTx },
            { label: l.daily, value: amount(limits.dailyTxMinor) },
            { label: l.usedTx, value: amount(limits.usedTodayTxMinor) },
            { label: l.dailyWithdraw, value: amount(limits.dailyWithdrawMinor) },
            { label: l.usedWithdraw, value: amount(limits.usedTodayWithdrawMinor) },
          ]}
        />
      </Card>
      <Card title={c.title}>
        <DataTable
          caption={c.title}
          columns={columns}
          rows={cases}
          rowKey={(k) => k.id}
          empty={c.empty}
        />
      </Card>
    </div>
  );
}

type BankAccount = UserDetail["bankAccounts"][number];

export function BanksTab({ user }: { user: UserDetail }) {
  const b = t.userView.banks;
  const columns: Column<BankAccount>[] = [
    {
      id: "iban",
      header: t.userView.fields.iban,
      cell: (a) => (
        <Personal
          userId={user.profile.id}
          field="iban"
          bankAccountId={a.id}
          masked={a.ibanMasked}
          label={`${t.userView.fields.iban} ${a.bankName}`}
        />
      ),
    },
    { id: "bank", header: b.bank, cell: (a) => a.bankName },
    { id: "owner", header: b.owner, cell: (a) => a.ownerNameMasked ?? t.none },
    { id: "verified", header: b.verified, cell: (a) => <JalaliDate value={a.verifiedAt} /> },
    {
      id: "state",
      header: b.state,
      cell: (a) => (
        <StatusPill tone={a.deletedAt ? "neutral" : "good"}>
          {a.deletedAt ? b.removed : b.live}
        </StatusPill>
      ),
    },
  ];
  return (
    <DataTable
      caption={t.userView.tabs.banks}
      columns={columns}
      rows={user.bankAccounts}
      rowKey={(a) => a.id}
      empty={b.empty}
    />
  );
}
