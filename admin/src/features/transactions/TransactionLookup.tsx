"use client";
import { useRouter } from "next/navigation";
import { Banner, PageHeader, SearchBox } from "@/components/ui";
import { t } from "@/copy/fa";
import { can, useMe } from "@/features/auth/hooks";
import { transactionPath } from "./hooks";

/** تراکنش‌ها: open one transaction by its reference. */
export function TransactionLookup() {
  const router = useRouter();
  const me = useMe();
  return (
    <>
      <PageHeader title={t.transactions.title} description={t.transactions.intro} />
      {can(me.data, "tx.read") ? (
        <SearchBox
          label={t.transactions.ref}
          placeholder="KF-"
          submitLabel={t.transactions.lookup}
          onSearch={(text) => router.push(transactionPath(text))}
          className="max-w-md"
        />
      ) : (
        <Banner tone="warn">{t.forbidden}</Banner>
      )}
    </>
  );
}
