import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EditPostForm } from "@/app/components/EditPostForm";
import { Loading, Narrow, PageTitle } from "@/app/components/Page";
import { isUuid } from "@/lib/ids";
import { getMyCatalogs } from "@/lib/catalogs";
import { requireMember } from "@/lib/member";
import { getFriends } from "@/lib/people";

export const metadata: Metadata = { title: "Edit card" };

export default function EditPostPage({ params }: PageProps<"/post/[id]/edit">) {
  return (
    <Narrow>
      <PageTitle>Edit card</PageTitle>
      <Suspense fallback={<Loading />}>
        <Editor params={params} />
      </Suspense>
    </Narrow>
  );
}

async function Editor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, userId } = await requireMember();
  if (!isUuid(id)) notFound();
  const [{ data: post }, { mine, joined }, friends, { data: rule }, { data: people }, { data: media }, { data: polls }] = await Promise.all([
    supabase
      .from("posts")
      .select("id, caption, catalog_id, only_me, paper, lettering, text_size, text_align")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle(),
    getMyCatalogs(supabase, userId),
    getFriends(supabase, userId),
    supabase.from("post_rules").select("mode").eq("post_id", id).maybeSingle(),
    supabase.from("post_rule_people").select("user_id").eq("post_id", id),
    supabase.from("post_media").select("position").eq("post_id", id).limit(1),
    supabase.from("poll_options").select("position").eq("post_id", id).limit(1),
  ]);
  if (!post) notFound();
  const options = [...mine, ...joined];
  // Photos in a pass can't move, and posts can stay in a catalog you've left.
  const fixed = post.catalog_id !== null && !options.some((item) => item.id === post.catalog_id);
  const { data: pass } = fixed
    ? await supabase.from("passes").select("catalog_id").eq("catalog_id", post.catalog_id).maybeSingle()
    : { data: null };
  const inPass = pass !== null;
  return (
    <EditPostForm
      id={post.id}
      caption={post.caption ?? ""}
      catalogId={post.catalog_id ?? ""}
      catalogs={options}
      fixed={fixed}
      inPass={inPass}
      friends={friends}
      audience={post.only_me ? "me" : (rule?.mode ?? "everyone")}
      words={media?.length || polls?.length ? null : { paper: post.paper, lettering: post.lettering, size: post.text_size, align: post.text_align }}
      people={(people ?? []).map((row) => row.user_id)}
    />
  );
}
