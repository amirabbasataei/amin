import { UsersPage } from "@/features/users/UsersPage";
import { one, type SearchParams } from "@/lib/params";

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  return <UsersPage cursor={one(query.cursor)} />;
}
