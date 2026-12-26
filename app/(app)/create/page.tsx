import type { Metadata } from "next";
import { Suspense } from "react";
import { Composer } from "@/app/components/Composer";
import { Loading, PageTitle } from "@/app/components/Page";
import { requireMember } from "@/lib/member";
import type { Catalog } from "@/types/database";

export const metadata: Metadata = { title: "New post" };

export default function CreatePage() {
  return (
    <>
      <PageTitle>New post</PageTitle>
      <Suspense fallback={<Loading />}>
        <ComposerLoader />
      </Suspense>
    </>
  );
}

async function ComposerLoader() {
  const { supabase, userId } = await requireMember();
  const { data, error } = await supabase
    .from("catalogs")
    .select("id, user_id, title, description")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return <Composer userId={userId} initialCatalogs={data as Catalog[]} />;
}
