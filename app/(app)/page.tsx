import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { Explore } from "@/app/components/Explore";
import { PushAsk } from "@/app/components/PushSwitch";
import { Rail } from "@/app/components/Rail";
import { StickyRow } from "@/app/components/Stickies";
import { Today } from "@/app/components/Today";
import { Loading } from "@/app/components/Page";
import { PostGrid } from "@/app/components/PostGrid";
import { PostList } from "@/app/components/PostCard";
import { DRAWER_COOKIE } from "@/lib/look";
import { startMember } from "@/lib/member";
import { hydratePosts, PROFILE_COLUMNS, type CardDetails } from "@/lib/posts";
import { getStickies } from "@/lib/stickies";
import type { PostRow, Profile } from "@/types/database";

const PAGE_SIZE = 20;

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <>
      <h1 className="sr-only">Drawer</h1>
      <div className="relative xl:static xl:mx-auto xl:max-w-[1040px]">
        <div className="min-w-0 md:pt-1 xl:w-[672px]">
          <Suspense fallback={<div className="h-[128px]" />}>
            <Pinned />
          </Suspense>
          <Suspense>
            <Today />
          </Suspense>
          <PushAsk />
          <Suspense fallback={<Loading />}>
            <Feed searchParams={searchParams} />
          </Suspense>
        </div>
        <Suspense>
          <Rail />
        </Suspense>
      </div>
    </>
  );
}

async function Pinned() {
  const { supabase, userId, ready } = await startMember();
  const [piles, { data: me }] = await Promise.all([
    getStickies(supabase, userId),
    supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).single(),
    ready,
  ]);
  return me ? <StickyRow piles={piles} me={me as Profile} /> : null;
}

async function Feed({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { before } = await searchParams;
  const { supabase, userId, ready } = await startMember();
  const cursor = typeof before === "string" && !isNaN(Date.parse(before)) ? before : null;

  // The database decides what belongs here: your cards, your friends', and shared catalogs'.
  const [{ data, error }] = await Promise.all([
    supabase.rpc("open_drawer", { p_before: cursor, p_limit: PAGE_SIZE, p_show: "all" }),
    ready,
  ]);
  if (error) throw new Error(error.message);

  const { rows, details } = data as { rows: PostRow[]; details: CardDetails };
  const page = rows.slice(0, PAGE_SIZE);
  const grid = (await cookies()).get(DRAWER_COOKIE)?.value === "grid";
  const posts = await hydratePosts(supabase, userId, page, { details, size: grid ? "s" : "m" });
  const older =
    rows.length > PAGE_SIZE
      ? `/?${new URLSearchParams({ before: page[page.length - 1].created_at })}`
      : null;

  return (
    <>
      {posts.length ? (
        grid ? (
          <div className="mx-auto max-w-2xl">
            <PostGrid posts={posts} faces />
          </div>
        ) : (
          <PostList posts={posts} beside />
        )
      ) : (
        <div className="mx-auto max-w-2xl px-3 py-8">
          <h2 className="title">{cursor ? "Nothing older than this." : "Your drawer is empty."}</h2>
          <p className="mb-4 mt-1 text-muted">
            {cursor
              ? "You've reached the first card."
              : "This is where new cards from your regulars arrive. Add a few people to start."}
          </p>
          <Link href={cursor ? "/" : "/friends"} className="btn btn-main">
            {cursor ? "Back to the front" : "Find friends"}
          </Link>
        </div>
      )}
      <section className="mx-auto flex max-w-2xl items-center justify-between gap-4 border-t border-line px-3 pb-7 pt-5 lg:mt-6 lg:border-0">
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
