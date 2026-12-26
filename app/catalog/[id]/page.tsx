import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { EmptyCard, ErrorCard } from "@/app/components/Feed";
import { PostList } from "@/app/components/PostList";
import type { Catalog, Post, Profile } from "@/types/database";
import { createClient } from "@/utils/supabase/server";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default function CatalogPage({ params }: PageProps<"/catalog/[id]">) {
  return (
    <main className="mx-auto w-full max-w-lg px-4 py-8">
      <Suspense
        fallback={<div className="h-[28rem] animate-pulse rounded-2xl bg-stone-200/70" />}
      >
        <CatalogView params={params} />
      </Suspense>
    </main>
  );
}

async function CatalogView({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) redirect("/login");
  if (!UUID.test(id)) notFound();

  const { data, error } = await supabase
    .from("catalogs")
    .select("id, user_id, title, description")
    .eq("id", id)
    .maybeSingle();
  if (error) return <ErrorCard message={error.message} />;
  if (!data) notFound();
  const catalog = data as Catalog;

  const [{ data: owner }, { data: posts, error: postsError }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", catalog.user_id).maybeSingle(),
    supabase
      .from("posts")
      .select("id, user_id, catalog_id, caption, image_url, created_at")
      .eq("catalog_id", catalog.id)
      // Only the owner's posts belong here, whatever catalog_id a post claims.
      .eq("user_id", catalog.user_id)
      .order("created_at", { ascending: false }),
  ]);
  if (postsError) return <ErrorCard message={postsError.message} />;

  const profile = owner as Profile | null;
  const feedPosts = (posts ?? []) as Post[];
  const isOwner = catalog.user_id === userId;

  return (
    <>
      <header className="mb-8">
        <h1 className="break-words font-serif text-3xl text-stone-900">{catalog.title}</h1>
        <p className="mt-1 text-sm text-stone-500">
          by {profile?.full_name || profile?.username || "Someone"} · {feedPosts.length}{" "}
          {feedPosts.length === 1 ? "post" : "posts"}
        </p>
        {catalog.description ? (
          <p className="mt-3 whitespace-pre-line break-words text-sm leading-6 text-stone-700">
            {catalog.description}
          </p>
        ) : null}
      </header>
      {feedPosts.length ? (
        <PostList posts={feedPosts} />
      ) : (
        <EmptyCard
          title="No posts yet"
          body="Nothing has been added to this catalog."
          href={isOwner ? "/create" : "/"}
          cta={isOwner ? "Post a photo" : "Back to feed"}
        />
      )}
    </>
  );
}
