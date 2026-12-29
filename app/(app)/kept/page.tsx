import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { PostGrid } from "@/app/components/PostGrid";
import { requireMember } from "@/lib/member";
import { hydratePosts, POST_COLUMNS } from "@/lib/posts";
import type { PostRow } from "@/types/database";

export const metadata: Metadata = { title: "Kept cards" };

export default function KeptPage() {
  return (
    <Narrow>
      <PageTitle note="Only you can see this.">Kept cards</PageTitle>
      <Suspense fallback={<Loading />}>
        <Kept />
      </Suspense>
    </Narrow>
  );
}

async function Kept() {
  const { supabase, userId } = await requireMember();
  const { data: keeps } = await supabase
    .from("keeps")
    .select("post_id")
    .order("created_at", { ascending: false })
    .limit(90);
  const ids = (keeps ?? []).map((keep) => keep.post_id as string);
  const { data, error } = await supabase.from("posts").select(POST_COLUMNS).in("id", ids);
  if (error) throw new Error(error.message);
  const rows = (data as PostRow[]).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  if (!rows.length) {
    return (
      <p className="px-3 text-muted md:px-0">
        Nothing yet. Open the three dots on a card and choose Keep this card.
      </p>
    );
  }
  return <PostGrid posts={await hydratePosts(supabase, userId, rows, { size: "s" })} />;
}
