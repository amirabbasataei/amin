import { DisputesPage } from "@/features/disputes/DisputesPage";
import { one, type SearchParams } from "@/lib/params";

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  return (
    <DisputesPage
      status={one(query.status)}
      assignee={one(query.assignee)}
      cursor={one(query.cursor)}
    />
  );
}
