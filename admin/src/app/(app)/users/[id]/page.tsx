import { UserPage } from "@/features/users/UserPage";
import { one, type SearchParams } from "@/lib/params";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const { id } = await params;
  const query = await searchParams;
  return <UserPage key={id} userId={id} tab={one(query.tab)} cursor={one(query.cursor)} />;
}
