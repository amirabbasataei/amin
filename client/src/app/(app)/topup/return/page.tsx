import { TopupReturn } from "@/features/topup/TopupReturn";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The API sends the browser here after the payment gateway, naming the top-up and nothing else. */
export default async function TopupReturnPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await searchParams;
  return <TopupReturn id={typeof id === "string" && ID.test(id) ? id : null} />;
}
