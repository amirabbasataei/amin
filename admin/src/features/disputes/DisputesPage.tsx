"use client";
import { useRouter } from "next/navigation";
import { Banner, PageHeader, Pager, SelectField } from "@/components/ui";
import { t } from "@/copy/fa";
import { can, useMe } from "@/features/auth/hooks";
import { QueryErrorState } from "@/features/errors/QueryErrorState";
import { withParams } from "@/lib/params";
import { DisputesTable } from "./DisputesTable";
import { useDisputes, type DisputeQuery } from "./hooks";

const STATUSES = ["open", "in_progress", "waiting_customer", "resolved", "rejected"] as const;
const STATUS_FILTERS = ["active", "all", ...STATUSES] as const;
const ASSIGNEE_FILTERS = ["all", "me", "none"] as const;

/** An unknown value in the address falls back to the default rather than reaching the API. */
const pick = <T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T =>
  allowed.find((a) => a === value) ?? fallback;

/** پرونده‌ها: the queue. Filters and the page live in the address, so a view can be shared. */
export function DisputesPage({
  status,
  assignee,
  cursor,
}: {
  status?: string;
  assignee?: string;
  cursor?: string;
}) {
  const router = useRouter();
  const me = useMe();
  const allowed = can(me.data, "disputes.read");
  const chosen = pick(status, STATUS_FILTERS, "active");
  const who = pick(assignee, ASSIGNEE_FILTERS, "all");
  const query: DisputeQuery = {
    ...(chosen === "all" ? {} : { status: chosen }),
    ...(who === "all" ? {} : { assignee: who }),
    ...(cursor ? { cursor } : {}),
  };
  const list = useDisputes(query, allowed);
  const f = t.disputes.filters;

  if (!allowed) {
    return (
      <>
        <PageHeader title={t.disputes.title} />
        <Banner tone="warn">{t.forbidden}</Banner>
      </>
    );
  }

  // Changing a filter starts again from the first page.
  const href = (next: { status?: string; assignee?: string; cursor?: string }) =>
    withParams("/disputes", { status: chosen, assignee: who === "all" ? null : who, ...next });
  const statusName = (s: (typeof STATUS_FILTERS)[number]) =>
    s === "all" ? f.all : s === "active" ? f.active : t.disputes.status[s];
  const assigneeName = { all: f.all, me: f.mine, none: f.unassigned };

  return (
    <>
      <PageHeader title={t.disputes.title} description={t.disputes.intro} />
      <div className="mb-4 flex flex-wrap gap-3">
        <SelectField
          label={f.status}
          value={chosen}
          onChange={(e) => router.replace(href({ status: e.target.value }))}
        >
          {STATUS_FILTERS.map((s) => (
            <option key={s} value={s}>
              {statusName(s)}
            </option>
          ))}
        </SelectField>
        <SelectField
          label={f.assignee}
          value={who}
          onChange={(e) =>
            router.replace(href({ assignee: e.target.value === "all" ? "" : e.target.value }))
          }
        >
          {ASSIGNEE_FILTERS.map((a) => (
            <option key={a} value={a}>
              {assigneeName[a]}
            </option>
          ))}
        </SelectField>
      </div>
      <DisputesTable
        caption={t.disputes.title}
        rows={list.data?.items ?? []}
        state={list.isPending ? "loading" : list.isError ? "error" : "ready"}
        error={<QueryErrorState error={list.error} onRetry={() => list.refetch()} />}
      />
      <Pager
        firstHref={cursor ? href({}) : null}
        nextHref={list.data?.nextCursor ? href({ cursor: list.data.nextCursor }) : null}
      />
    </>
  );
}
