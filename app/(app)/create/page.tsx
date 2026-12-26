import type { Metadata } from "next";
import { Suspense } from "react";
import { Composer } from "@/app/components/Composer";
import { Loading, PageTitle } from "@/app/components/Page";
import { getMyCatalogs } from "@/lib/catalogs";
import { requireMember } from "@/lib/member";

export const metadata: Metadata = { title: "New post" };

export default function CreatePage({ searchParams }: PageProps<"/create">) {
  return (
    <>
      <PageTitle>New post</PageTitle>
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
  const { mine, joined } = await getMyCatalogs(supabase, userId);
  const catalogs = [...mine, ...joined];
  const startIn = catalogs.find((item) => item.id === catalog)?.id ?? "";
  return <Composer key={startIn} userId={userId} initialCatalogs={catalogs} startIn={startIn} />;
}
