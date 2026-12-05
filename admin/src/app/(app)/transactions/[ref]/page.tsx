import { TransactionPage } from "@/features/transactions/TransactionPage";

export default async function Page({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  return <TransactionPage txRef={decodeURIComponent(ref)} />;
}
