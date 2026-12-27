import type { Metadata } from "next";
import { Suspense } from "react";
import { Composer } from "@/app/components/Composer";
import { Loading } from "@/app/components/Page";
import { getMyCatalogs } from "@/lib/catalogs";
import { requireMember } from "@/lib/member";
import { getFriends } from "@/lib/people";

export const metadata: Metadata = { title: "Add a card" };

export default function CreatePage({ searchParams }: PageProps<"/create">) {
  return (
    <>
      <h1 className="sr-only">Add a card</h1>
      <Suspense fallback={<Loading />}>
        <ComposerLoader searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function ComposerLoader({
  searchParams,
}: {
  searchParams: PageProps<"/create">["searchParams"];
}) {
  const { catalog } = await searchParams;
  const { supabase, userId } = await requireMember();
  const [{ mine, joined }, friends] = await Promise.all([
    getMyCatalogs(supabase, userId),
    getFriends(supabase, userId),
  ]);
  const catalogs = [...mine, ...joined];
  const startIn = catalogs.find((item) => item.id === catalog)?.id ?? "";
  return (
    <Composer
      key={startIn}
      userId={userId}
      initialCatalogs={catalogs}
      friends={friends}
      startIn={startIn}
    />
  );
}
