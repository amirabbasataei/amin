"use client";
import { useRouter } from "next/navigation";
import { SearchBox } from "@/components/ui";
import { t } from "@/copy/fa";
import { transactionPath } from "@/features/transactions/hooks";
import { useUserSearch } from "@/features/users/search-context";

/** A transaction reference starts with its `KF` prefix; anything else is a way to find a customer. */
const LOOKS_LIKE_REF = /^kf[\s-]?/i;

/**
 * The search box in the top bar. It only decides which screen to open; what the text means is decided by the
 * server. A reference goes into the address (it identifies a transaction, not a person); anything else is
 * handed to the users screen in memory.
 */
export function GlobalSearch({ users, transactions }: { users: boolean; transactions: boolean }) {
  const router = useRouter();
  const { setTerm } = useUserSearch();
  if (!users && !transactions) return null;
  return (
    <SearchBox
      label={t.search.global}
      placeholder={t.search.placeholder}
      submitLabel={t.search.submit}
      clearOnSubmit
      className="w-full max-w-md"
      onSearch={(text) => {
        if (transactions && (LOOKS_LIKE_REF.test(text) || !users)) {
          router.push(transactionPath(text));
        } else {
          setTerm(text);
          router.push("/users");
        }
      }}
    />
  );
}
