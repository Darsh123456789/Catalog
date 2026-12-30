import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/app/components/BackLink";
import { Loading } from "@/app/components/Page";
import { PostCard } from "@/app/components/PostCard";
import { isUuid } from "@/lib/ids";
import { requireMember } from "@/lib/member";
import { displayName } from "@/lib/people";
import { hydratePosts, POST_COLUMNS } from "@/lib/posts";
import type { PostRow } from "@/types/database";

export default function PostPage({ params }: PageProps<"/post/[id]">) {
  return (
    <div className="mx-auto max-w-2xl md:pt-4 lg:max-w-[1180px] lg:px-4">
      <BackLink />
      <Suspense fallback={<Loading />}>
        <PostView params={params} />
      </Suspense>
    </div>
  );
}

async function PostView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, userId } = await requireMember();
  if (!isUuid(id)) notFound();
  const { data: row, error } = await supabase
    .from("posts")
    .select(POST_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) notFound();
  const [post] = await hydratePosts(supabase, userId, [row as PostRow], { size: "full" });
  if (!post) notFound();
  return (
    <>
      <h1 className="sr-only">Card by {displayName(post.author)}</h1>
      <PostCard post={post} whole />
    </>
  );
}
