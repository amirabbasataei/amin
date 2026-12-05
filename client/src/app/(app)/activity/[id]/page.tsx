"use client";
import { useParams } from "next/navigation";
import { TransactionDetail } from "@/features/activity/TransactionDetail";

/** The segment is the transaction's reference (`KF-…`). */
export default function TransactionPage() {
  const { id } = useParams<{ id: string }>();
  return <TransactionDetail txRef={id} />;
}
