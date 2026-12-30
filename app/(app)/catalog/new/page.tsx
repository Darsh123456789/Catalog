import type { Metadata } from "next";
import { Suspense } from "react";
import { NewCatalogForm } from "@/app/components/CatalogForms";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { requireMember } from "@/lib/member";
import { getFriends } from "@/lib/people";

export const metadata: Metadata = { title: "New catalog" };

export default function NewCatalogPage() {
  return (
    <Narrow>
      <PageTitle>New catalog</PageTitle>
      <Suspense fallback={<Loading as="form" />}>
        <FormLoader />
      </Suspense>
    </Narrow>
  );
}

async function FormLoader() {
  const { supabase, userId } = await requireMember();
  return <NewCatalogForm friends={await getFriends(supabase, userId)} />;
}
