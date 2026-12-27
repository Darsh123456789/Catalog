import Link from "next/link";
import { Suspense } from "react";
import { Explore } from "@/app/components/Explore";
import { Today } from "@/app/components/Today";
import { Loading } from "@/app/components/Page";
import { PostList } from "@/app/components/PostCard";
import { requireMember } from "@/lib/member";
import { hydratePosts, POST_COLUMNS } from "@/lib/posts";
import type { PostRow } from "@/types/database";

const PAGE_SIZE = 20;

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <>
      <h1 className="sr-only">Drawer</h1>
      <Suspense>
        <Today />
      </Suspense>
      <Suspense fallback={<Loading />}>
        <Feed searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Feed({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { before } = await searchParams;
  const { supabase, userId } = await requireMember();
  const cursor = typeof before === "string" && !isNaN(Date.parse(before)) ? before : null;

  // The database decides what belongs here: your cards, your friends', and shared catalogs'.
  const fast = await supabase.rpc("drawer", { p_before: cursor, p_limit: PAGE_SIZE + 1 });
  // Until 007_hardening.sql has been run there's no such function. Remove this bridge after.
  const missing = fast.error && ["PGRST202", "42883"].includes(fast.error.code);
  const { data, error } = missing
    ? await supabase
        .from("posts")
        .select(POST_COLUMNS)
        .lt("created_at", cursor ?? new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(PAGE_SIZE + 1)
    : fast;
  if (error) throw new Error(error.message);

  const rows = data as PostRow[];
  const page = rows.slice(0, PAGE_SIZE);
  const posts = await hydratePosts(supabase, userId, page);
  const older =
    rows.length > PAGE_SIZE ? `/?before=${encodeURIComponent(page[page.length - 1].created_at)}` : null;

  return (
    <>
      {posts.length ? (
        <PostList posts={posts} />
      ) : (
        <div className="mx-auto max-w-2xl px-3 py-8 lg:max-w-[1280px]">
          <h2 className="title">{cursor ? "Nothing older than this." : "Your drawer is empty."}</h2>
          <p className="mb-4 mt-1 text-muted">
            {cursor
              ? "You've reached the first card."
              : "This is where new cards from your friends arrive. Add a few people to start."}
          </p>
          <Link href={cursor ? "/" : "/friends"} className="btn btn-main">
            {cursor ? "Back to the front" : "Find friends"}
          </Link>
        </div>
      )}
      <section className="mx-auto flex max-w-2xl items-center justify-between gap-4 border-t border-line px-3 pb-7 pt-5 lg:mt-6 lg:max-w-[1280px] lg:border-0">
        <div>
          <h2 className="subtitle">That&apos;s the back of the drawer.</h2>
          <p className="mt-0.5 text-muted">
            {older ? (
              <Link href={older} className="hover:underline">
                See older cards
              </Link>
            ) : (
              "You've seen every card."
            )}
          </p>
        </div>
        <Link href="/create" className="btn btn-ink shrink-0">
          Share your story
        </Link>
      </section>
      {cursor ? null : (
        <Suspense>
          <Explore />
        </Suspense>
      )}
    </>
  );
}
