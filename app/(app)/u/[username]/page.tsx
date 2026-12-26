import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Icon } from "@/app/components/Icon";
import { MyPasses } from "@/app/components/MyPasses";
import { CatalogTabs } from "@/app/components/CatalogTabs";
import { Avatar } from "@/app/components/Avatar";
import { FriendButton } from "@/app/components/FriendButton";
import { Loading } from "@/app/components/Page";
import { PostGrid } from "@/app/components/PostGrid";
import { CATALOG_COLUMNS } from "@/lib/catalog";
import { getMyCatalogs } from "@/lib/catalogs";
import { requireMember } from "@/lib/member";
import { displayName, getFriendships } from "@/lib/people";
import { hydratePosts, POST_COLUMNS, PROFILE_COLUMNS } from "@/lib/posts";
import type { Catalog, PostRow, Profile, Streak } from "@/types/database";

export default function ProfilePage({ params }: PageProps<"/u/[username]">) {
  return (
    <Suspense fallback={<Loading />}>
      <ProfileView params={params} />
    </Suspense>
  );
}

async function ProfileView({ params }: { params: Promise<{ username: string }> }) {
  const username = decodeURIComponent((await params).username);
  const { supabase, userId } = await requireMember();
  const { data, error } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("username", username)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) notFound();
  const person = data as Profile;
  const isMe = person.id === userId;
  const name = displayName(person);

  const [friendships, { data: block }, { data: catalogs }, { data: rows, error: postsError }, { data: streaks }] =
    await Promise.all([
      getFriendships(supabase, userId),
      supabase.from("blocks").select("blocked_id").eq("blocked_id", person.id).maybeSingle(),
      supabase
        .from("catalogs")
        .select(CATALOG_COLUMNS)
        .eq("user_id", person.id)
        .eq("kind", "catalog")
        .order("created_at", { ascending: false }),
      supabase
        .from("posts")
        .select(POST_COLUMNS)
        .eq("user_id", person.id)
        .order("created_at", { ascending: false })
        .limit(60),
      supabase.rpc("get_streak", { person: person.id }),
    ]);
  const streak = (streaks as Streak[] | null)?.[0];
  if (postsError) throw new Error(postsError.message);
  const friendship = block ? "blocked" : (friendships.get(person.id) ?? "none");
  const { joined, invited } = isMe
    ? await getMyCatalogs(supabase, userId)
    : { joined: [], invited: [] };
  const posts = await hydratePosts(supabase, userId, rows as PostRow[]);

  return (
    <>
      <header className="px-4 md:px-0">
        <div className="flex items-center gap-4">
          <Avatar person={person} size="lg" />
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-extrabold leading-tight md:text-3xl">{name}</h1>
            <p className="truncate text-muted">@{person.username}</p>
            {streak?.days ? (
              <p className="mt-1 flex items-center gap-1 font-bold">
                <Icon name="flame" filled className="size-5 text-tab-deep" />
                {streak.days}-day streak
              </p>
            ) : null}
          </div>
        </div>
        {person.bio ? <p className="mt-4 whitespace-pre-line break-words">{person.bio}</p> : null}
        <div className="mt-4">
          {isMe ? (
            <Link href="/settings" className="btn btn-quiet">
              Edit profile and settings
            </Link>
          ) : (
            <FriendButton personId={person.id} name={name} friendship={friendship} />
          )}
        </div>
      </header>

      {isMe || catalogs?.length ? (
        <section className="mt-8 px-4 md:px-0">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold">Catalogs</h2>
            {isMe ? (
              <Link href="/catalog/new" className="link">
                New catalog
              </Link>
            ) : null}
          </div>
          {catalogs?.length ? (
            <CatalogTabs catalogs={catalogs as Catalog[]} />
          ) : (
            <p className="text-muted">Group posts into an album, or start one with friends.</p>
          )}
          {invited.length ? (
            <>
              <h3 className="mb-3 mt-6 font-bold">You&apos;re invited to</h3>
              <CatalogTabs catalogs={invited} />
            </>
          ) : null}
          {joined.length ? (
            <>
              <h3 className="mb-3 mt-6 font-bold">Shared with you</h3>
              <CatalogTabs catalogs={joined} />
            </>
          ) : null}
        </section>
      ) : null}

      {isMe ? <MyPasses /> : null}

      <section className="mt-8">
        <h2 className="mb-3 px-4 text-lg font-bold md:px-0">Posts</h2>
        {posts.length ? (
          <PostGrid posts={posts} />
        ) : (
          <p className="px-4 text-muted md:px-0">
            {isMe
              ? "Nothing yet. Your posts will collect here."
              : friendship === "friends"
                ? `${name} hasn't posted yet.`
                : `Only friends can see ${name}'s posts.`}
          </p>
        )}
      </section>
    </>
  );
}
