import { DisputePage } from "@/features/disputes/DisputePage";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DisputePage key={id} disputeId={id} />;
}
