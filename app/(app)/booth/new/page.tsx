import type { Metadata } from "next";
import { Suspense } from "react";
import { BoothForm } from "@/app/components/BoothForm";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { requireMember } from "@/lib/member";
import { getFriends } from "@/lib/people";

export const metadata: Metadata = { title: "New booth" };

export default function NewBoothPage({ searchParams }: PageProps<"/booth/new">) {
  return (
    <Narrow>
      <PageTitle note="Pick one of your regulars to talk to, or a few for a group.">Who&apos;s sitting down?</PageTitle>
      <Suspense fallback={<Loading as="rows" />}>
        <Pick searchParams={searchParams} />
      </Suspense>
    </Narrow>
  );
}

async function Pick({ searchParams }: { searchParams: PageProps<"/booth/new">["searchParams"] }) {
  const { card } = await searchParams;
  const { supabase, userId } = await requireMember();
  return <BoothForm friends={await getFriends(supabase, userId)} card={typeof card === "string" ? card : undefined} />;
}
