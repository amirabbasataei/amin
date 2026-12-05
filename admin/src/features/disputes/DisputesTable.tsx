"use client";
import { faDigits } from "@amin/fa-kit";
import type { ReactNode } from "react";
import { ButtonLink, DataTable, JalaliDate, Ltr, StatusPill, type Column } from "@/components/ui";
import { t } from "@/copy/fa";
import type { DisputeStatus, DisputeSummary } from "@/lib/api/types";

const tone = {
  open: "info",
  in_progress: "info",
  waiting_customer: "warn",
  resolved: "good",
  rejected: "neutral",
} as const;

export function DisputeStatusPill({ status }: { status: DisputeStatus }) {
  return <StatusPill tone={tone[status]}>{t.disputes.status[status]}</StatusPill>;
}

export function DisputesTable({
  caption,
  rows,
  state = "ready",
  error,
  showCustomer = true,
}: {
  caption: string;
  rows: readonly DisputeSummary[];
  state?: "ready" | "loading" | "error";
  error?: ReactNode;
  showCustomer?: boolean;
}) {
  const c = t.disputes.columns;
  const columns: Column<DisputeSummary>[] = [
    {
      id: "number",
      header: c.number,
      cell: (d) => (
        <ButtonLink
          variant="ghost"
          className="min-h-8 px-2"
          href={`/disputes/${d.id}`}
          aria-label={t.disputes.number(d.caseNo)}
        >
          {faDigits(d.caseNo)}
        </ButtonLink>
      ),
    },
    { id: "subject", header: c.subject, cell: (d) => d.subject },
    { id: "status", header: c.status, cell: (d) => <DisputeStatusPill status={d.status} /> },
    { id: "category", header: c.category, cell: (d) => t.disputes.category[d.category] },
    ...(showCustomer
      ? [
          {
            id: "customer",
            header: c.customer,
            cell: (d: DisputeSummary) => (
              <span>
                {d.userNameMasked ?? t.userView.noName}
                <Ltr className="ms-2 text-muted">{faDigits(d.userPhoneMasked)}</Ltr>
              </span>
            ),
          },
        ]
      : []),
    {
      id: "assignee",
      header: c.assignee,
      cell: (d) => d.assignee?.fullName ?? t.disputes.unassigned,
    },
    { id: "created", header: c.created, cell: (d) => <JalaliDate value={d.createdAt} /> },
  ];
  return (
    <DataTable
      caption={caption}
      columns={columns}
      rows={rows}
      rowKey={(d) => d.id}
      state={state}
      error={error}
      empty={t.disputes.empty}
    />
  );
}
