"use client";
import { faDigits } from "@amin/fa-kit";
import {
  Banner,
  Button,
  ButtonLink,
  DataTable,
  JalaliDate,
  Ltr,
  PageHeader,
  Pager,
  SearchBox,
  type Column,
} from "@/components/ui";
import { t } from "@/copy/fa";
import { can, useMe } from "@/features/auth/hooks";
import { QueryErrorState } from "@/features/errors/QueryErrorState";
import type { UserListItem } from "@/lib/api/types";
import { withParams } from "@/lib/params";
import { UserStatusPill } from "./display";
import { useUsers } from "./hooks";
import { useUserSearch } from "./search-context";

const columns: Column<UserListItem>[] = [
  { id: "phone", header: t.users.columns.phone, cell: (u) => <Ltr>{faDigits(u.phoneMasked)}</Ltr> },
  { id: "name", header: t.users.columns.name, cell: (u) => u.nameMasked ?? t.userView.noName },
  { id: "level", header: t.users.columns.level, cell: (u) => t.level(u.kycLevel) },
  {
    id: "status",
    header: t.users.columns.status,
    cell: (u) => <UserStatusPill status={u.status} />,
  },
  {
    id: "created",
    header: t.users.columns.created,
    cell: (u) => <JalaliDate value={u.createdAt} style="date" />,
  },
  {
    id: "open",
    header: t.users.columns.open,
    cell: (u) => (
      <ButtonLink
        variant="ghost"
        className="min-h-8 px-2"
        href={`/users/${u.id}`}
        aria-label={t.users.openOf(faDigits(u.phoneMasked))}
      >
        {t.users.open}
      </ButtonLink>
    ),
  },
];

/** کاربران: find a customer, or page through the newest. Everything personal arrives masked. */
export function UsersPage({ cursor }: { cursor?: string }) {
  const me = useMe();
  const allowed = can(me.data, "users.read");
  const { term, setTerm } = useUserSearch();
  const list = useUsers(term, cursor, allowed);

  if (!allowed) {
    return (
      <>
        <PageHeader title={t.users.title} />
        <Banner tone="warn">{t.forbidden}</Banner>
      </>
    );
  }

  const unrecognised = list.data?.searchedAs?.length === 0;
  const empty = !term ? t.users.empty : unrecognised ? t.users.unrecognised : t.users.noMatch;

  return (
    <>
      <PageHeader title={t.users.title} description={t.users.intro} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchBox
          key={term}
          label={t.users.searchLabel}
          placeholder={t.search.placeholder}
          submitLabel={t.search.submit}
          initial={term}
          onSearch={setTerm}
          className="w-full max-w-xl"
        />
        {term ? (
          <Button variant="ghost" onClick={() => setTerm("")}>
            {t.users.clear}
          </Button>
        ) : null}
      </div>
      <DataTable
        caption={term ? t.users.results : t.users.newest}
        columns={columns}
        rows={list.data?.items ?? []}
        rowKey={(u) => u.id}
        state={list.isPending ? "loading" : list.isError ? "error" : "ready"}
        empty={empty}
        error={<QueryErrorState error={list.error} onRetry={() => list.refetch()} />}
      />
      {term ? null : (
        <Pager
          firstHref={cursor ? "/users" : null}
          nextHref={
            list.data?.nextCursor ? withParams("/users", { cursor: list.data.nextCursor }) : null
          }
        />
      )}
    </>
  );
}
