import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EditPostForm } from "@/app/components/EditPostForm";
import { Loading, PageTitle } from "@/app/components/Page";
import { isUuid } from "@/lib/ids";
import { requireMember } from "@/lib/member";

export const metadata: Metadata = { title: "Edit post" };

export default function EditPostPage({ params }: PageProps<"/post/[id]/edit">) {
  return (
    <>
      <PageTitle>Edit post</PageTitle>
      <Suspense fallback={<Loading />}>
        <Editor params={params} />
      </Suspense>
    </>
  );
}

async function Editor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, userId } = await requireMember();
  if (!isUuid(id)) notFound();
  const [{ data: post }, { data: catalogs }] = await Promise.all([
    supabase
      .from("posts")
      .select("id, caption, catalog_id")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase.from("catalogs").select("id, title").eq("user_id", userId).order("title"),
  ]);
  if (!post) notFound();
  return (
    <EditPostForm
      id={post.id}
      caption={post.caption ?? ""}
      catalogId={post.catalog_id ?? ""}
      catalogs={(catalogs ?? []) as { id: string; title: string }[]}
    />
  );
}
