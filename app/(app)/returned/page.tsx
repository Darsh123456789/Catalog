import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DecideReturned } from "@/app/components/FatePicker";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { requireMember } from "@/lib/member";
import { getSortCards } from "@/lib/posts";

export const metadata: Metadata = { title: "Cards that came back" };

export default function ReturnedPage() {
  return (
    <Narrow>
      <PageTitle note="The catalog they were in was deleted. Only you can see them until you decide.">
        Cards that came back
      </PageTitle>
      <Suspense fallback={<Loading />}>
        <Returned />
      </Suspense>
    </Narrow>
  );
}

async function Returned() {
  const { supabase, userId } = await requireMember();
  const { data, error } = await supabase
    .from("posts")
    .select("id, caption, returned_from")
    .eq("user_id", userId)
    .not("returned_from", "is", null)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  if (!data.length) {
    return (
      <div className="px-3 md:px-0">
        <p className="mb-4 text-muted">You&apos;ve decided about all of them.</p>
        <Link href="/me" className="btn btn-quiet">
          Go to your cards
        </Link>
      </div>
    );
  }
  const cards = await getSortCards(supabase, userId, data);
  return <DecideReturned key={cards.map((card) => card.id).join()} cards={cards} />;
}
