import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Loading } from "@/app/components/Page";
import { PostList } from "@/app/components/PostCard";
import { isUuid } from "@/lib/ids";
import { requireMember } from "@/lib/member";
import { displayName } from "@/lib/people";
import { hydratePosts, POST_COLUMNS, PROFILE_COLUMNS } from "@/lib/posts";
import type { Catalog, PostRow, Profile } from "@/types/database";

export default function CatalogPage({ params }: PageProps<"/catalog/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <CatalogView params={params} />
    </Suspense>
  );
}

async function CatalogView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, userId } = await requireMember();
  if (!isUuid(id)) notFound();
  const { data, error } = await supabase
    .from("catalogs")
    .select("id, user_id, title, description")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) notFound();
  const catalog = data as Catalog;

  const [{ data: owner }, { data: rows, error: postsError }] = await Promise.all([
    supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", catalog.user_id).maybeSingle(),
    supabase
      .from("posts")
      .select(POST_COLUMNS)
      .eq("catalog_id", catalog.id)
      .order("created_at", { ascending: false })
      .limit(60),
  ]);
  if (postsError) throw new Error(postsError.message);
  const posts = await hydratePosts(supabase, userId, rows as PostRow[]);
  const person = owner as Profile | null;

  return (
    <>
      <header className="mb-7 px-4 md:px-0">
        <div className="flex border-b-[3px] border-tab">
          <h1 className="max-w-full break-words rounded-t-xl bg-tab px-4 py-1.5 text-3xl font-extrabold tracking-tight">
            {catalog.title}
          </h1>
        </div>
        {catalog.description ? (
          <p className="mt-3 whitespace-pre-line break-words">{catalog.description}</p>
        ) : null}
        {person ? (
          <p className="mt-2 text-muted">
            Kept by{" "}
            <Link href={`/u/${person.username}`} className="link text-ink">
              {displayName(person)}
            </Link>
          </p>
        ) : null}
      </header>
      {posts.length ? (
        <PostList posts={posts} />
      ) : (
        <div className="px-4 md:px-0">
          <p className="mb-4 text-muted">This catalog is empty.</p>
          {catalog.user_id === userId ? (
            <Link href="/create" className="btn btn-main">
              Post something
            </Link>
          ) : null}
        </div>
      )}
    </>
  );
}
