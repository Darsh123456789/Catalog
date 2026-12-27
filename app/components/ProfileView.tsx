import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/app/components/Avatar";
import { sitWith } from "@/app/actions/booth";
import { FriendButton } from "@/app/components/FriendButton";
import { Icon } from "@/app/components/Icon";
import { MyPasses } from "@/app/components/MyPasses";
import { PersonMenu } from "@/app/components/PersonMenu";
import { PostGrid } from "@/app/components/PostGrid";
import { Together } from "@/app/components/Together";
import { Shelf } from "@/app/components/Shelf";
import { CATALOG_COLUMNS } from "@/lib/catalog";
import { getMyCatalogs, getShelf } from "@/lib/catalogs";
import { requireMember } from "@/lib/member";
import { monthIn } from "@/lib/months";
import { displayName, getFriendships } from "@/lib/people";
import { hydratePosts, POST_COLUMNS, PROFILE_COLUMNS } from "@/lib/posts";
import type { Catalog, PostRow, Profile, Streak } from "@/types/database";

async function sitDown(personId: string) {
  "use server";
  await sitWith(personId);
}

/** Someone's profile, or your own when there's no username. */
export async function ProfileView({ username }: { username?: string }) {
  if (username !== undefined && !/^[\w.%-]{1,40}$/.test(username)) notFound();
  const { supabase, userId, settings } = await requireMember();
  const lookup = supabase.from("profiles").select(PROFILE_COLUMNS);
  const { data, error } = await (username === undefined
    ? lookup.eq("id", userId)
    : lookup.eq("username", username)
  ).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) notFound();
  const person = data as Profile;
  const isMe = person.id === userId;
  const name = displayName(person);

  const [friendships, { data: block }, { data: quieted }, catalogs, posts, { data: streaks }] = await Promise.all([
    getFriendships(supabase, userId),
    supabase.from("blocks").select("blocked_id").eq("blocked_id", person.id).maybeSingle(),
    supabase.from("quieted").select("person_id").eq("person_id", person.id).maybeSingle(),
    isMe
      ? getMyCatalogs(supabase, userId)
      : supabase
          .from("catalogs")
          .select(CATALOG_COLUMNS)
          .eq("user_id", person.id)
          .eq("kind", "catalog")
          .order("created_at", { ascending: false })
          .then((result) => ({ mine: (result.data ?? []) as Catalog[], joined: [], invited: [] })),
    supabase
      .from("posts")
      .select(POST_COLUMNS)
      .eq("user_id", person.id)
      .order("created_at", { ascending: false })
      .limit(60)
      .then((result) => {
        if (result.error) throw new Error(result.error.message);
        return hydratePosts(supabase, userId, result.data as PostRow[]);
      })
      .then((posts) => [...posts.filter((post) => post.pinned), ...posts.filter((post) => !post.pinned)]),
    supabase.rpc("get_streak", { person: person.id }),
  ]);
  const inside = [...catalogs.mine, ...catalogs.joined];
  const [shelf, { data: scores }, { data: filled }] = await Promise.all([
    getShelf(supabase, userId, inside.filter((catalog) => catalog.kind === "catalog")),
    supabase.rpc("guess_score", { person: person.id }),
    supabase.rpc("pages_filled", { p_people: [person.id] }),
  ]);
  const score = (scores as { correct: number; total: number }[] | null)?.[0];
  const pages = (filled as { filled: number }[] | null)?.[0]?.filled ?? 0;
  const streak = (streaks as Streak[] | null)?.[0];
  const friendship = block ? "blocked" : (friendships.get(person.id) ?? "none");

  return (
    <div className="mx-auto max-w-2xl md:pt-4 lg:max-w-4xl">
      <header className="px-3 pb-2.5 pt-4">
        <div className="flex items-center gap-3.5">
          <Avatar person={person} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="title break-words">{name}</h1>
            {person.bio ? (
              <p className="whitespace-pre-line break-words">{person.bio}</p>
            ) : isMe ? (
              <Link href="/settings" className="text-muted hover:underline">
                Add a line about yourself
              </Link>
            ) : (
              <p className="truncate text-muted">@{person.username}</p>
            )}
            {streak?.days || score?.total ? (
              <p className="text-muted">
                {[
                  streak?.days ? `${streak.days}-day streak` : "",
                  score?.total ? `${score.correct} of ${score.total} predictions right` : "",
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            ) : null}
          </div>
          {isMe ? (
            <Link
              href="/settings"
              aria-label="Edit profile and settings"
              className="grid size-11 shrink-0 place-items-center hover:bg-wash"
            >
              <Icon name="settings" />
            </Link>
          ) : (
            <PersonMenu person={person} name={name} friendship={friendship} quieted={Boolean(quieted)} />
          )}
        </div>
        {isMe ? null : (
          <div className="mt-3 flex flex-wrap gap-2">
            {friendship === "friends" ? (
              <>
                <form action={sitDown.bind(null, person.id)}>
                  <button type="submit" className="btn btn-main">
                    <Icon name="booth" className="size-5" />
                    Slide into the Booth
                  </button>
                </form>
                <Link href={`/pages/${encodeURIComponent(person.username)}`} className="btn btn-quiet">
                  Fill a page
                </Link>
              </>
            ) : (
              <FriendButton personId={person.id} name={name} friendship={friendship} />
            )}
          </div>
        )}
      </header>

      {catalogs.invited.length ? (
        <section className="px-3 pb-2 pt-1">
          <h2 className="subtitle">You&apos;re invited</h2>
          <ul>
            {catalogs.invited.map((catalog) => (
              <li key={catalog.id}>
                <Link
                  href={`/catalog/${catalog.id}`}
                  className="flex min-h-11 items-center justify-between border-b border-line hover:bg-wash"
                >
                  {catalog.title}
                  <Icon name="right" className="size-5" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {shelf.length || isMe ? (
        <section aria-label="Catalogs">
          <Shelf items={shelf} />
          {isMe ? (
            <Link href="/catalog/new" className="flex min-h-12 items-center gap-2 px-3 hover:bg-wash">
              <Icon name="add" className="size-5" />
              New catalog
            </Link>
          ) : null}
        </section>
      ) : null}

      {isMe ? (
        <Together
          pages={pages}
          month={monthIn(settings!.time_zone)}
          lastMonth={monthIn(settings!.time_zone, -1)}
          friendships={inside.filter((catalog) => catalog.kind === "friendship")}
        />
      ) : null}
      {isMe ? <MyPasses /> : null}

      <section aria-label="Cards" className="mt-3.5">
        {posts.length ? (
          <PostGrid posts={posts} />
        ) : (
          <p className="px-3 text-muted">
            {isMe
              ? "Nothing yet. Your cards will collect here."
              : friendship === "friends"
                ? `${name} hasn't shared anything yet.`
                : `Only ${name}'s friends can see their cards.`}
          </p>
        )}
      </section>
    </div>
  );
}
