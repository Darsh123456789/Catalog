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
      <h1 className="sr-only">Home</h1>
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

  // The database only returns your own posts and your friends'.
  let query = supabase
    .from("posts")
    .select(POST_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(PAGE_SIZE + 1);
  if (cursor) query = query.lt("created_at", cursor);
  const { data, error } = await query;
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
        <div className="px-4 pb-8 md:px-0">
          <h2 className="text-2xl font-bold">{cursor ? "That's everything" : "It's quiet in here"}</h2>
          <p className="mb-5 mt-1 text-muted">
            {cursor ? "There are no older posts." : "Add a few friends and their posts will show up here."}
          </p>
          <Link href={cursor ? "/" : "/friends"} className="btn btn-main">
            {cursor ? "Back to the latest" : "Find friends"}
          </Link>
        </div>
      )}
      {older ? (
        <p className="px-4 pb-6 md:px-0">
          <Link href={older} className="link">
            See older posts
          </Link>
        </p>
      ) : null}
      <section className="bg-tab px-4 py-6 md:rounded-lg md:px-6">
        <h2 className="text-2xl font-extrabold">Share your story</h2>
        <p className="mb-4 mt-0.5">Your friends would like to hear from you, too.</p>
        <Link href="/create" className="btn bg-ink text-white hover:bg-ink/85">
          Post something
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
