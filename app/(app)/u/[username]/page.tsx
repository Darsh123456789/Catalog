import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Avatar } from "@/app/components/Avatar";
import { FriendButton } from "@/app/components/FriendButton";
import { Loading } from "@/app/components/Page";
import { PostGrid } from "@/app/components/PostGrid";
import { requireMember } from "@/lib/member";
import { displayName, getFriendships } from "@/lib/people";
import { hydratePosts, POST_COLUMNS, PROFILE_COLUMNS } from "@/lib/posts";
import type { Catalog, PostRow, Profile } from "@/types/database";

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

  const [friendships, { data: block }, { data: catalogs }, { data: rows, error: postsError }] =
    await Promise.all([
      getFriendships(supabase, userId),
      supabase.from("blocks").select("blocked_id").eq("blocked_id", person.id).maybeSingle(),
      supabase
        .from("catalogs")
        .select("id, user_id, title, description")
        .eq("user_id", person.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("posts")
        .select(POST_COLUMNS)
        .eq("user_id", person.id)
        .order("created_at", { ascending: false })
        .limit(60),
    ]);
  if (postsError) throw new Error(postsError.message);
  const friendship = block ? "blocked" : (friendships.get(person.id) ?? "none");
  const posts = await hydratePosts(supabase, userId, rows as PostRow[]);

  return (
    <>
      <header className="px-4 md:px-0">
        <div className="flex items-center gap-4">
          <Avatar person={person} size="lg" />
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-extrabold leading-tight md:text-3xl">{name}</h1>
            <p className="truncate text-muted">@{person.username}</p>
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

      {catalogs?.length ? (
        <section className="mt-8 px-4 md:px-0">
          <h2 className="mb-3 text-lg font-bold">Catalogs</h2>
          <ul className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
            {(catalogs as Catalog[]).map((catalog) => (
              <li key={catalog.id}>
                <Link href={`/catalog/${catalog.id}`} className="group flex border-b-2 border-tab">
                  <span className="divider-tab text-base group-hover:bg-tab-deep">{catalog.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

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
