import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { Explore } from "@/app/components/Explore";
import { Pills } from "@/app/components/Pills";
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
      <div className="xl:mx-auto xl:grid xl:max-w-[1040px] xl:grid-cols-[minmax(0,672px)_280px] xl:justify-between xl:gap-14">
        <div className="min-w-0 md:pt-1">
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
        <Suspense fallback={<div />}>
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

const EMPTY = {
  all: ["Your drawer is empty.", "This is where new cards from your friends arrive. Add a few people to start."],
  catalogs: ["No cards in your catalogs yet.", "Cards from catalogs you own or share show up here."],
  mine: ["You haven't posted yet.", "Your own cards collect here."],
  added: ["Nothing here.", "Cards from people who added you wait here until you add them back."],
};
const SHOWS = { all: "Everything", catalogs: "Catalogs", mine: "Yours", added: "Added you" };

async function Feed({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { before, show } = await searchParams;
  const which = typeof show === "string" && show in SHOWS ? (show as keyof typeof SHOWS) : "all";
  const { supabase, userId, ready } = await startMember();
  const cursor = typeof before === "string" && !isNaN(Date.parse(before)) ? before : null;

  // The database decides what belongs here: your cards, your friends', and shared catalogs'.
  // `added` counts people who added you, whom you haven't added back. Their cards wait in a
  // place of their own.
  const [{ data, error }] = await Promise.all([
    supabase.rpc("open_drawer", { p_before: cursor, p_limit: PAGE_SIZE, p_show: which }),
    ready,
  ]);
  if (error) throw new Error(error.message);

  const { rows, added, details } = data as { rows: PostRow[]; added: number; details: CardDetails };
  const page = rows.slice(0, PAGE_SIZE);
  const grid = (await cookies()).get(DRAWER_COOKIE)?.value === "grid";
  const posts = await hydratePosts(supabase, userId, page, { details, size: grid ? "s" : "m" });
  const older =
    rows.length > PAGE_SIZE
      ? `/?${new URLSearchParams({ ...(which !== "all" && { show: which }), before: page[page.length - 1].created_at })}`
      : null;

  return (
    <>
      <div className="mx-auto max-w-2xl pt-1">
        <Pills
          label="What's in the Drawer"
          items={(Object.keys(SHOWS) as (keyof typeof SHOWS)[])
            .filter((id) => id !== "added" || added || which === "added")
            .map((id) => ({
              href: id === "all" ? "/" : `/?show=${id}`,
              label: SHOWS[id],
              on: which === id,
              count: id === "added" ? added : undefined,
            }))}
        />
      </div>
      {which === "added" && added ? (
        <p className="mx-auto mb-3 max-w-2xl px-3 text-muted md:px-0">
          These people added you, so you see their cards. <Link href="/friends" className="link">Add them back</Link> to share yours.
        </p>
      ) : null}
      {posts.length ? (
        grid ? (
          <div className="mx-auto max-w-2xl">
            <PostGrid posts={posts} faces />
          </div>
        ) : (
          <PostList posts={posts} />
        )
      ) : (
        <div className="mx-auto max-w-2xl px-3 py-8">
          <h2 className="title">{cursor ? "Nothing older than this." : EMPTY[which][0]}</h2>
          <p className="mb-4 mt-1 text-muted">
            {cursor
              ? "You've reached the first card."
              : EMPTY[which][1]}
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
      {cursor || which !== "all" ? null : (
        <Suspense>
          <Explore />
        </Suspense>
      )}
    </>
  );
}
